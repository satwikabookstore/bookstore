import { publicSupabaseFromEnv } from "./worker-catalog";
import { runtimeEnv } from "./worker-env";
import {
  acceptShipment,
  cancelShipment,
  getShipmentLabel,
  quoteShipment,
  scheduleShipmentPickup,
  trackShipment,
  normalizedTrackingStatus,
  type ShipmozoOrder,
} from "./lib/shipmozo";

type PublicSupabase = { url: string; key: string };
type AdminUser = { id: string; email: string | null };
type OrderRow = Record<string, unknown>;

const SETTING_DEFAULTS = {
  cod_enabled: false,
  cod_advance_paise: 10000,
  cod_max_order_paise: null,
  free_shipping_threshold_paise: null,
  cod_terms: "I agree the advance is non-refundable if I refuse delivery",
  cod_refund_before_ship: true,
  cod_refund_on_rto: false,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function bearer(request: Request) {
  const header = request.headers.get("authorization") || "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

function errorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  if (data && typeof data === "object" && "error" in data) {
    const message = (data as { error?: unknown }).error;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}

function serviceConfig(): PublicSupabase | null {
  const env = runtimeEnv();
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return null;
  return { url, key };
}

async function rest(config: PublicSupabase, token: string, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("apikey", config.key);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${config.url}/rest/v1/${path}`, { ...init, headers });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  return { ok: response.ok, status: response.status, data, headers: response.headers };
}

async function requireAdmin(
  request: Request,
  env: unknown,
): Promise<{ config: PublicSupabase; token: string; user: AdminUser } | Response> {
  const token = bearer(request);
  if (!token) return json({ ok: false, error: "Missing Authorization bearer token" }, 401);

  const config = publicSupabaseFromEnv(env);
  if (!config) return json({ ok: false, error: "Supabase is not configured" }, 503);

  const userResponse = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.key, Authorization: `Bearer ${token}` },
  });
  if (!userResponse.ok) return json({ ok: false, error: "Invalid or expired session" }, 401);
  const user = (await userResponse.json()) as { id?: string; email?: string };
  if (!user.id) return json({ ok: false, error: "Invalid or expired session" }, 401);

  const adminResponse = await rest(
    config,
    token,
    `admins?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`,
  );
  if (!adminResponse.ok) return json({ ok: false, error: "Could not check admin access" }, 502);
  const rows = adminResponse.data;
  if (!Array.isArray(rows) || rows.length === 0) return json({ ok: false, error: "Not an admin" }, 403);

  return { config, token, user: { id: user.id, email: user.email || null } };
}

function asNumber(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function hydrateOrder(order: OrderRow): OrderRow {
  const address = order.address;
  const embedded =
    address && typeof address === "object" ? (address as { cod?: Record<string, unknown> }).cod : undefined;
  if (!embedded || order.payment_mode) return order;
  return {
    ...order,
    payment_mode: embedded.payment_mode || "prepaid",
    payment_status: embedded.payment_status || order.payment_status,
    advance_paise: embedded.advance_paise || 0,
    balance_due_paise: embedded.balance_due_paise || 0,
    cod_amount_paise: embedded.cod_amount_paise || 0,
    advance_refund_status: embedded.advance_refund_status || "not_required",
    cod_status: embedded.cod_status || "none",
    cod_remitted_at: embedded.cod_remitted_at || null,
  };
}

function matchesQuery(order: OrderRow, q: string) {
  const s = q.toLowerCase();
  return [order.id, order.customer_name, order.phone, order.email, order.razorpay_order_id, order.awb, order.tracking_number, order.courier].some(
    (value) => typeof value === "string" && value.toLowerCase().includes(s),
  );
}

async function listOrders(config: PublicSupabase, token: string, url: URL) {
  const params = new URLSearchParams({ select: "*,order_items(*)", order: "created_at.desc" });
  const status = url.searchParams.get("status");
  const paymentStatus = url.searchParams.get("payment_status");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const workflow = url.searchParams.get("workflow");
  const paymentGroup = url.searchParams.get("payment_group");
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("page_size") || 25)));
  if (status) params.set("order_status", `eq.${status}`);
  if (paymentStatus) params.set("payment_status", `eq.${paymentStatus}`);
  if (from) params.append("created_at", `gte.${from}`);
  if (to) params.append("created_at", `lte.${to}`);
  if (workflow === "pending") params.set("order_status", "in.(new,pending)");
  if (workflow === "waiting_to_be_packed") params.set("order_status", "eq.waiting_to_be_packed");
  if (workflow === "waiting_to_be_picked") params.set("order_status", "in.(packed,waiting_to_be_packed,picked)");
  if (workflow === "shipped") params.set("order_status", "in.(shipped,in_transit,out_for_delivery)");
  if (workflow === "delivered") params.set("order_status", "eq.delivered");
  if (workflow === "exceptions") params.set("order_status", "in.(rto,cancelled)");
  // Shipping-stage tabs are authoritative for orders that already have a shipment
  // workflow state. Older orders may keep payment metadata in the address snapshot
  // and would otherwise disappear before hydrateOrder() can restore it.
  if (paymentGroup === "paid" && (!workflow || workflow === "pending")) params.set("payment_status", "in.(paid,advance_paid,cod_collected_pending_remittance,cod_remitted)");
  if (paymentGroup === "prospects") params.set("payment_status", "in.(pending,advance_pending,failed,expired)");
  params.set("limit", String(pageSize)); params.set("offset", String((page - 1) * pageSize));

  let result = await rest(config, token, `orders?${params.toString()}`);
  if (!result.ok) {
    const fallback = new URLSearchParams(params);
    fallback.set("select", "*");
    result = await rest(config, token, `orders?${fallback.toString()}`);
  }
  if (!result.ok) return result;
  const q = url.searchParams.get("q") || "";
  const rows = (Array.isArray(result.data) ? result.data : []).map((row) => hydrateOrder(row as OrderRow));
  const filtered = q ? rows.filter((row) => matchesQuery(row, q)) : rows;
  const range = result.headers?.get("content-range") || "";
  return { ...result, data: filtered, total: Number(range.split("/")[1]) || filtered.length, page, page_size: pageSize };
}

function dashboardStats(orders: OrderRow[]) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const isToday = (order: OrderRow) => {
    const value = String(order.created_at || "");
    return Boolean(value) && !Number.isNaN(Date.parse(value)) && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(value)) === today;
  };
  const paid = orders.filter((order) => order.payment_status === "paid");
  const pending = orders.filter(
    (order) => order.payment_status === "pending" || order.payment_status === "advance_pending",
  );
  const revenue = paid.reduce((sum, order) => sum + asNumber(order.total_paise), 0);
  const advanceRevenue = orders
    .filter((order) =>
      ["advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(order.payment_status)),
    )
    .reduce((sum, order) => sum + asNumber(order.advance_paise), 0);
  const codToCollect = orders.filter(
    (order) =>
      order.payment_mode === "cod_advance" &&
      order.payment_status === "advance_paid" &&
      !["delivered", "rto", "cancelled"].includes(String(order.order_status)),
  );
  const codRemittance = orders.filter((order) => order.payment_status === "cod_collected_pending_remittance");
  return {
    todayOrders: orders.filter(isToday).length,
    todayRevenuePaise: orders.filter((order) => isToday(order) && order.payment_status === "paid").reduce((sum, order) => sum + asNumber(order.total_paise), 0),
    totalOrders: orders.length,
    paidOrders: paid.length,
    pendingOrders: pending.length,
    totalRevenuePaise: revenue + advanceRevenue,
    codToCollectPaise: codToCollect.reduce((sum, order) => sum + asNumber(order.balance_due_paise), 0),
    codToCollectCount: codToCollect.length,
    codRemittancePendingPaise: codRemittance.reduce((sum, order) => sum + asNumber(order.balance_due_paise), 0),
    codRemittancePendingCount: codRemittance.length,
    ordersToPack: paid.filter((order) => order.order_status === "waiting_to_be_packed").length,
    awaitingPickup: paid.filter((order) => ["packed", "waiting_to_be_picked", "picked"].includes(String(order.order_status))).length,
    inTransit: paid.filter((order) => ["shipped", "in_transit", "out_for_delivery"].includes(String(order.order_status))).length,
    deliveredOrders: paid.filter((order) => order.order_status === "delivered").length,
    cancelledOrders: orders.filter((order) => order.order_status === "cancelled").length,
    exceptionOrders: orders.filter((order) => ["rto", "cancelled"].includes(String(order.order_status))).length,
    prepaidOrders: paid.filter((order) => order.payment_mode !== "cod_advance").length,
    codOrders: orders.filter((order) => order.payment_mode === "cod_advance").length,
    averageOrderValuePaise: paid.length ? Math.round(revenue / paid.length) : 0,
  };
}

function slugify(name: string) {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "product";
}

function productRow(input: Record<string, unknown>, withSlug: boolean) {
  const row: Record<string, unknown> = {};
  const copy = [
    "name",
    "description",
    "tagline",
    "category",
    "author",
    "publisher",
    "isbn",
    "language",
    "edition",
    "format",
    "featured",
    "image_url",
    "finishes",
    "styles",
    "lengths",
    "active",
    "slug",
    "sku",
    "purchase_cost_paise",
    "low_stock_threshold",
  ] as const;
  for (const key of copy) {
    if (input[key] !== undefined) row[key] = input[key];
  }
  if (input.price_paise !== undefined) row.price_paise = Math.max(0, Math.round(asNumber(input.price_paise)));
  if (input.mrp_paise !== undefined) row.mrp_paise = Math.max(0, Math.round(asNumber(input.mrp_paise)));
  if (input.stock !== undefined) row.stock = Math.max(0, Math.round(asNumber(input.stock)));
  if (input.pages !== undefined) row.pages = Math.max(0, Math.round(asNumber(input.pages)));
  if (input.weight_grams !== undefined) row.weight_grams = Math.max(1, Math.round(asNumber(input.weight_grams)));
  if (input.length !== undefined) row.length = Math.max(0.1, asNumber(input.length));
  if (input.breadth !== undefined) row.breadth = Math.max(0.1, asNumber(input.breadth));
  if (input.height !== undefined) row.height = Math.max(0.1, asNumber(input.height));
  if (input.purchase_cost_paise !== undefined) row.purchase_cost_paise = Math.max(0, Math.round(asNumber(input.purchase_cost_paise)));
  if (input.low_stock_threshold !== undefined) row.low_stock_threshold = Math.max(0, Math.round(asNumber(input.low_stock_threshold)));
  if (withSlug && row.slug === undefined) row.slug = slugify(String(input.name || ""));
  if (withSlug && row.name !== undefined) row.name = String(row.name).trim();
  return row;
}

function categorySlug(name: string) {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return slug || `category-${Date.now()}`;
}

function categoryRow(input: Record<string, unknown>, withSlug: boolean) {
  const row: Record<string, unknown> = {};
  for (const key of ["name", "description", "active", "slug"] as const) {
    if (input[key] !== undefined) row[key] = input[key];
  }
  if (input.sort_order !== undefined) row.sort_order = Math.max(0, Math.round(asNumber(input.sort_order)));
  if (row.name !== undefined) row.name = String(row.name).trim();
  if (row.description !== undefined) row.description = String(row.description).trim();
  if (row.slug !== undefined) row.slug = categorySlug(String(row.slug));
  if (withSlug && row.slug === undefined) row.slug = categorySlug(String(input.name || ""));
  return row;
}

function reviewRow(input: Record<string, unknown>) {
  const customerName = String(input.customer_name || "").trim();
  const body = String(input.body || "").trim();
  const imageUrl = String(input.image_url || "").trim();
  const rating = Math.round(asNumber(input.rating));
  const source = String(input.source || "website");
  const permission = Boolean(input.permission);
  const published = Boolean(input.published);
  if (!customerName) return { error: "customer_name is required" };
  if (!body) return { error: "body is required" };
  if (rating < 1 || rating > 5) return { error: "rating must be 1–5" };
  if (!["website", "whatsapp", "instagram"].includes(source)) return { error: "invalid source" };
  if (published && !permission) return { error: "Customer permission is required before publishing" };
  return {
    row: {
      customer_name: customerName,
      city: String(input.city || "").trim(),
      rating,
      body,
      image_url: imageUrl,
      product_id: input.product_id || null,
      source,
      verified: Boolean(input.verified),
      permission,
      published,
      review_date: input.review_date || new Date().toISOString().slice(0, 10),
    },
  };
}

function shapeReview(row: Record<string, unknown>) {
  const product = row.products;
  const joined = product && typeof product === "object" && !Array.isArray(product) ? product : null;
  const first = Array.isArray(product) ? product[0] : joined;
  const info = first && typeof first === "object" ? (first as Record<string, unknown>) : null;
  return {
    ...row,
    product_slug: info && typeof info.slug === "string" ? info.slug : null,
    product_name: info && typeof info.name === "string" ? info.name : null,
    products: undefined,
  };
}

function asBool(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0) return false;
  return fallback;
}

function asIntOrNull(value: unknown) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function normalizeSettings(raw: Record<string, unknown>) {
  const max = asIntOrNull(raw.cod_max_order_paise);
  const free = asIntOrNull(raw.free_shipping_threshold_paise);
  const advance = asIntOrNull(raw.cod_advance_paise);
  return {
    cod_enabled: asBool(raw.cod_enabled, SETTING_DEFAULTS.cod_enabled),
    cod_advance_paise: advance == null ? SETTING_DEFAULTS.cod_advance_paise : Math.max(0, advance),
    cod_max_order_paise: max != null && max > 0 ? max : null,
    free_shipping_threshold_paise: free != null && free >= 0 ? free : null,
    cod_terms:
      String(raw.cod_terms || SETTING_DEFAULTS.cod_terms)
        .trim()
        .slice(0, 300) || SETTING_DEFAULTS.cod_terms,
    cod_refund_before_ship: asBool(raw.cod_refund_before_ship, true),
    cod_refund_on_rto: asBool(raw.cod_refund_on_rto, false),
  };
}

function missingTable(data: unknown) {
  const message = errorMessage(data, "");
  return /store_settings|schema cache|does not exist|PGRST205/i.test(message);
}

async function readBody(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function duplicateCoupon(data: unknown) {
  return /duplicate|23505|already exists/i.test(errorMessage(data, ""));
}

function couponWrite(input: Record<string, unknown>): { error: string } | { row: Record<string, unknown> } {
  const code = String(input.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,40}$/.test(code)) return { error: "Use 2–40 letters or numbers" };
  const discountType = input.discount_type === "flat" || input.discount_type === "percentage" ? input.discount_type : "";
  if (!discountType) return { error: "Choose percentage or flat" };
  const discountValue = Number(input.discount_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) return { error: "Enter a discount value" };
  if (discountType === "percentage" && discountValue > 100) return { error: "Percentage cannot be more than 100" };
  const rawMin = input.min_order_value;
  const minBlank = rawMin == null || String(rawMin).trim() === "";
  const minOrder = minBlank ? null : Number(rawMin);
  if (minOrder != null && (!Number.isFinite(minOrder) || minOrder < 0)) {
    return { error: "Minimum order must be zero or more" };
  }
  return {
    row: {
      code,
      discount_type: discountType,
      discount_value: discountValue,
      min_order_value: minOrder,
      is_active: input.is_active !== false && input.is_active !== "false",
    },
  };
}

async function listCoupons() {
  const config = serviceConfig();
  if (!config) return { ok: false, status: 503, data: { message: "SUPABASE_SERVICE_ROLE_KEY is not set" } };
  const newest = await rest(
    config,
    config.key,
    "coupons?select=id,code,discount_type,discount_value,min_order_value,is_active,expires_at,created_at&order=created_at.desc",
  );
  if (newest.ok || !/created_at/i.test(errorMessage(newest.data, ""))) return newest;
  return rest(
    config,
    config.key,
    "coupons?select=id,code,discount_type,discount_value,min_order_value,is_active,expires_at&order=id.desc",
  );
}

function isUuid(value: string) {
  // UUID version/variant bits are not relevant for routing an order.
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function uploadImage(request: Request, config: PublicSupabase, token: string, bucket: string) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return json({ ok: false, error: "file is required" }, 400);
  if (!file.type.startsWith("image/")) return json({ ok: false, error: "Only image uploads are allowed" }, 400);
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const folder = bucket === "review-images" ? "reviews" : "products";
  const path = `${folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const response = await fetch(`${config.url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${token}`,
      "Content-Type": file.type,
      "x-upsert": "false",
    },
    body: file,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    return json({ ok: false, error: errorMessage(data, "Upload failed") }, 400);
  }
  return json({ ok: true, url: `${config.url}/storage/v1/object/public/${bucket}/${path}` });
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function ordersCsv(orders: OrderRow[]) {
  const header = [
    "id",
    "created_at",
    "customer_name",
    "phone",
    "email",
    "total_paise",
    "currency",
    "payment_status",
    "payment_mode",
    "advance_paise",
    "balance_due_paise",
    "cod_amount_paise",
    "cod_status",
    "order_status",
    "razorpay_order_id",
    "razorpay_payment_id",
    "tracking_number",
    "courier",
    "awb",
  ];
  const lines = orders.map((order) => header.map((key) => csvEscape(order[key])).join(","));
  return [header.join(","), ...lines].join("\n");
}

/** Rejects a request that is not a signed-in admin. Returns null when access is allowed. */
export async function gateAdmin(request: Request): Promise<Response | null> {
  const auth = await requireAdmin(request, runtimeEnv());
  return auth instanceof Response ? auth : null;
}

/** Admin JSON for the live worker. Uses the signed-in admin token and Supabase row security. */
export async function publicAdminResponse(request: Request, env: unknown): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/admin/")) return null;
  if (url.pathname === "/api/admin/reviews" && request.method === "GET") return null;

  const auth = await requireAdmin(request, runtimeEnv());
  if (auth instanceof Response) return auth;
  const { config, token, user } = auth;
  const method = request.method;
  const path = url.pathname;

  if (path === "/api/admin/me" && method === "GET") {
    return json({ ok: true, admin: user });
  }

  if (path === "/api/admin/notifications" && method === "GET") {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 30)));
    const unread = url.searchParams.get("unread") === "true" ? "&read_at=is.null" : "";
    const result = await rest(config, token, `admin_notifications?select=*&order=created_at.desc&limit=${limit}${unread}`);
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Admin operations migration is required") }, 503);
    return json({ ok: true, notifications: result.data || [] });
  }
  if (path === "/api/admin/notifications/read-all" && method === "POST") {
    const result = await rest(config, token, "admin_notifications?read_at=is.null", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ read_at: new Date().toISOString() }) });
    return result.ok ? json({ ok: true, updated: Array.isArray(result.data) ? result.data.length : 0 }) : json({ ok: false, error: errorMessage(result.data, "Could not update notifications") }, 503);
  }
  const notificationMatch = path.match(/^\/api\/admin\/notifications\/([^/]+)\/read$/);
  if (notificationMatch && method === "POST") {
    const result = await rest(config, token, `admin_notifications?id=eq.${encodeURIComponent(notificationMatch[1])}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ read_at: new Date().toISOString() }) });
    return result.ok ? json({ ok: true, updated: 1 }) : json({ ok: false, error: errorMessage(result.data, "Could not update notification") }, 503);
  }
  if (path === "/api/admin/activity-logs" && method === "GET") {
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    const result = await rest(config, token, `admin_activity_logs?select=*&order=created_at.desc&limit=${limit}`);
    return result.ok ? json({ ok: true, logs: result.data || [] }) : json({ ok: false, error: errorMessage(result.data, "Admin operations migration is required") }, 503);
  }
  if (path === "/api/admin/integration-status" && method === "GET") {
    const env = runtimeEnv() as Record<string, string | undefined>;
    const integrations = { supabase: { configured: Boolean(config.url && config.key), verified: Boolean(config.url && config.key) }, razorpay: { configured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), verified: false }, shipmozo: { configured: Boolean(env.SHIPMOZO_API_KEY && env.SHIPMOZO_BASE_URL), verified: false }, email: { configured: Boolean(env.RESEND_API_KEY || env.SMTP_HOST), verified: false } };
    const logs = await rest(config, token, "integration_logs?select=*&order=created_at.desc&limit=20");
    return json({ ok: true, integrations, recent_logs: logs.ok && Array.isArray(logs.data) ? logs.data : [] });
  }
  if (path === "/api/admin/integration-logs" && method === "GET") {
    const result = await rest(config, token, "integration_logs?select=*&order=created_at.desc&limit=100");
    return result.ok ? json({ ok: true, logs: result.data || [] }) : json({ ok: false, error: errorMessage(result.data, "Admin operations migration is required") }, 503);
  }
  if (path === "/api/admin/search" && method === "GET") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 80);
    if (q.length < 2) return json({ ok: true, results: [] });
    const [orders, products] = await Promise.all([listOrders(config, token, url), rest(config, token, "products?select=id,name,sku,isbn&limit=500")]);
    const results = [...((Array.isArray(orders.data) ? orders.data : []) as OrderRow[]).filter((o) => matchesQuery(o, q)).slice(0, 8).map((o) => ({ type: "order", id: o.id, label: o.id, meta: `${o.customer_name || "Customer"} · ${o.order_status || ""}`, link: "/admin/orders" })), ...((Array.isArray(products.data) ? products.data : []) as OrderRow[]).filter((p) => [p.name, p.sku, p.isbn].some((v) => String(v || "").toLowerCase().includes(q))).slice(0, 8).map((p) => ({ type: "product", id: p.id, label: p.name, meta: p.sku || p.isbn || "Book", link: "/admin/products" }))];
    return json({ ok: true, results });
  }

  if (path === "/api/admin/stats" && method === "GET") {
    const orders = await listOrders(config, token, new URL(request.url));
    if (!orders.ok) return json({ ok: false, error: errorMessage(orders.data, "Could not load orders") }, 502);
    return json({ ok: true, ...dashboardStats(orders.data as OrderRow[]) });
  }

  if (path === "/api/admin/shipments" && method === "GET") {
    // Shipment status is a normalized value (for example, pickup_pending),
    // while orders store the raw workflow status (packed/waiting_to_be_picked).
    // Do not pass shipment-only filters into the raw order query.
    const orderUrl = new URL(url);
    for (const key of ["status", "courier", "page", "page_size"]) orderUrl.searchParams.delete(key);
    const orders = await listOrders(config, token, orderUrl);
    if (!orders.ok) return json({ ok: false, error: errorMessage(orders.data, "Could not load shipments") }, 502);
    let all = (Array.isArray(orders.data) ? orders.data : []).filter((order) => order.shipmozo_order_id || order.awb || order.tracking_number || ["waiting_to_be_packed", "packed", "waiting_to_be_picked", "picked", "shipped", "in_transit", "out_for_delivery", "delivered"].includes(String(order.order_status)));
    // Refresh provider-owned shipment states before building the workspace tabs. Otherwise
    // a local waiting_to_be_picked row can remain visible after Shipmozo cancelled it.
    const refreshable = all.filter((order) => order.awb && !["delivered", "rto", "cancelled"].includes(String(order.order_status)));
    const refreshed = await Promise.all(refreshable.map(async (order) => {
      try {
        const tracking = await trackShipment(runtimeEnv(), String(order.awb));
        const next = normalizedTrackingStatus(tracking, String(order.order_status));
        if (next === String(order.order_status)) return order;
        const saved = await rest(config, token, `orders?id=eq.${encodeURIComponent(String(order.id))}`, {
          method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_status: next }),
        });
        return saved.ok ? { ...order, order_status: next } : order;
      } catch (error) {
        console.warn("[admin/shipments] Shipmozo status sync failed", order.id, error instanceof Error ? error.message : error);
        return order;
      }
    }));
    const refreshedById = new Map(refreshed.map((order) => [String(order.id), order]));
    all = all.map((order) => refreshedById.get(String(order.id)) || order);
    const normalize = (order: OrderRow) => { const raw = String(order.order_status); if (["cancelled", "rto"].includes(raw)) return "exception"; if (raw === "delivered") return "delivered"; if (raw === "out_for_delivery") return "out_for_delivery"; if (["picked", "shipped", "in_transit"].includes(raw)) return "in_transit"; if (["packed", "waiting_to_be_picked"].includes(raw)) return "pickup_pending"; if (raw === "waiting_to_be_packed") return "ready_to_dispatch"; return "unassigned"; };
    const requested = url.searchParams.get("status"); const courier = url.searchParams.get("courier");
    const filtered = all.filter((order) => (!requested || normalize(order) === requested) && (!courier || String(order.courier || "") === courier));
    const page = Math.max(1, Number(url.searchParams.get("page") || 1)); const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("page_size") || 25)));
    const count = (status: string) => all.filter((o) => normalize(o) === status).length; const costs = all.map((o) => Number(o.courier_cost)).filter(Number.isFinite); const counts = { total: all.length, ready_to_dispatch: count("ready_to_dispatch"), pickup_pending: count("pickup_pending"), picked_up: all.filter((o) => ["picked", "in_transit", "out_for_delivery"].includes(String(o.order_status))).length, in_transit: count("in_transit"), out_for_delivery: count("out_for_delivery"), delivered: count("delivered"), exceptions: count("exception"), rto: all.filter((o) => String(o.order_status) === "rto").length };
    return json({ ok: true, shipments: filtered.slice((page - 1) * pageSize, page * pageSize).map((o) => ({ ...o, normalized_shipping_status: normalize(o) })), total: filtered.length, page, page_size: pageSize, counts, shipping_expense: costs.reduce((a, b) => a + b, 0), average_shipping_cost: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null, couriers: [...new Set(all.map((o) => o.courier).filter(Boolean))] });
  }

  if (path === "/api/admin/finance" && method === "GET") {
    const ordersResult = await listOrders(config, token, url); if (!ordersResult.ok) return json({ ok: false, error: errorMessage(ordersResult.data, "Could not load finance records") }, 502);
    const orders = Array.isArray(ordersResult.data) ? ordersResult.data : []; const gross = orders.reduce((s, o) => s + (Array.isArray(o.order_items) ? o.order_items.reduce((x, i) => x + asNumber(i.price_paise_snapshot) * asNumber(i.quantity), 0) : asNumber(o.total_paise)), 0); const paid = orders.filter((o) => ["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(o.payment_status))); const prepaid = paid.filter((o) => o.payment_mode !== "cod_advance"); const cod = paid.filter((o) => o.payment_mode === "cod_advance");
    const [tx, st, rf] = await Promise.all([rest(config, token, "financial_transactions?select=*&order=created_at.desc&limit=500"), rest(config, token, "financial_settlements?select=*&order=created_at.desc&limit=200"), rest(config, token, "financial_refunds?select=*&order=requested_at.desc&limit=200")]); const transactions = tx.ok && Array.isArray(tx.data) ? tx.data : []; const settlements = st.ok && Array.isArray(st.data) ? st.data : []; const refunds = rf.ok && Array.isArray(rf.data) ? rf.data : []; const shipping = orders.reduce((s, o) => s + asNumber(o.courier_cost), 0); const purchase = orders.reduce((s, o) => s + (Array.isArray(o.order_items) ? o.order_items.reduce((x, i) => x + asNumber(i.purchase_cost_snapshot_paise) * asNumber(i.quantity), 0) : 0), 0); const net = paid.reduce((s, o) => s + asNumber(o.total_paise), 0);
    const rows = orders.map((o) => { const cost = Array.isArray(o.order_items) ? o.order_items.reduce((x, i) => x + asNumber(i.purchase_cost_snapshot_paise) * asNumber(i.quantity), 0) : 0; const ship = asNumber(o.courier_cost); return { ...o, gross_paise: Array.isArray(o.order_items) ? o.order_items.reduce((x, i) => x + asNumber(i.price_paise_snapshot) * asNumber(i.quantity), 0) : asNumber(o.total_paise), purchase_cost_paise: cost, purchase_cost_known: Array.isArray(o.order_items) && o.order_items.every((i) => i.purchase_cost_snapshot_paise != null), shipping_expense_paise: ship, contribution_paise: asNumber(o.total_paise) - cost - ship }; });
    return json({ ok: true, metrics: { gross_order_value_paise: gross, discounts_paise: orders.reduce((s, o) => s + asNumber(o.discount_paise || (o.address && (o.address as Record<string, unknown>).discount_paise)), 0), net_sales_paise: net, prepaid_received_paise: prepaid.reduce((s, o) => s + asNumber(o.total_paise), 0), cod_order_value_paise: cod.reduce((s, o) => s + asNumber(o.total_paise), 0), confirmed_cod_paise: cod.filter((o) => o.payment_status === "cod_remitted").reduce((s, o) => s + asNumber(o.total_paise), 0), pending_cod_paise: cod.filter((o) => o.payment_status !== "cod_remitted").reduce((s, o) => s + asNumber(o.total_paise), 0), purchase_cost_paise: purchase, shipping_expense_paise: shipping, gateway_fee_paise: transactions.filter((t) => t.transaction_type === "payment_gateway_fee").reduce((s, t) => s + asNumber(t.amount_paise), 0), refund_paise: refunds.reduce((s, r) => s + asNumber(r.amount_paise), 0), contribution_paise: rows.filter((o) => ["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(o.payment_status))).reduce((s, o) => s + o.contribution_paise, 0), incomplete_cost_orders: rows.filter((o) => !o.purchase_cost_known).length }, orders: rows, transactions, settlements, refunds });
  }
  if (path === "/api/admin/finance/transactions" && method === "POST") {
    const input = await readBody(request); const row = { transaction_ref: String(input.transaction_ref || `FIN-${crypto.randomUUID()}`), order_id: input.order_id || null, transaction_type: input.transaction_type || "financial_adjustment", amount_paise: Math.max(0, Math.round(Number(input.amount_paise) || 0)), currency: "INR", entry_side: input.entry_side === "debit" ? "debit" : "credit", provider: input.provider || null, provider_reference: input.provider_reference || null, status: input.status || "recorded", source: input.source || "admin", idempotency_ref: input.idempotency_ref || null, reason: String(input.reason || ""), admin_user_id: user.id };
    const result = await rest(config, token, "financial_transactions?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not record transaction") }, 400); return json({ ok: true, transaction: Array.isArray(result.data) ? result.data[0] : result.data });
  }
  if (path === "/api/admin/finance/settlements" && method === "POST") { const input = await readBody(request); const gross = Math.max(0, Math.round(Number(input.gross_amount_paise) || 0)); const deductions = Math.max(0, Math.round(Number(input.deductions_paise) || 0)); const row = { settlement_ref: String(input.settlement_ref || "").trim(), provider: String(input.provider || "").trim(), period_start: input.period_start || null, period_end: input.period_end || null, gross_amount_paise: gross, deductions_paise: deductions, net_amount_paise: Math.max(0, Math.round(Number(input.net_amount_paise ?? gross - deductions))), bank_reference: input.bank_reference || null, settlement_date: input.settlement_date || null, status: input.status || "unreconciled", notes: String(input.notes || ""), admin_user_id: user.id }; if (!row.settlement_ref || !row.provider) return json({ ok: false, error: "Settlement reference and provider are required" }, 400); const result = await rest(config, token, "financial_settlements?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not record settlement") }, 400); return json({ ok: true, settlement: Array.isArray(result.data) ? result.data[0] : result.data }, 201); }
  if (path === "/api/admin/refunds" && method === "POST") { const input = await readBody(request); const orderId = String(input.order_id || ""); const orderResult = await rest(config, token, `orders?id=eq.${orderId}&select=*`); const order = Array.isArray(orderResult.data) ? orderResult.data[0] as OrderRow : null; if (!order) return json({ ok: false, error: "Order not found" }, 404); if (!["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(order.payment_status))) return json({ ok: false, error: "No captured payment is eligible for refund" }, 400); const amount = Math.round(Number(input.amount_paise) || 0); if (amount <= 0) return json({ ok: false, error: "Refund amount must be positive" }, 400); const existing = await rest(config, token, `financial_refunds?order_id=eq.${orderId}&select=amount_paise,status`); const refunded = Array.isArray(existing.data) ? existing.data.filter((x) => x.status !== "rejected").reduce((sum, x) => sum + asNumber(x.amount_paise), 0) : 0; if (refunded + amount > asNumber(order.total_paise)) return json({ ok: false, error: "Cumulative refunds cannot exceed captured order amount" }, 400); const ref = String(input.refund_ref || `REF-${crypto.randomUUID()}`); const status = String(input.status || "pending_provider"); const provider = order.payment_mode === "cod_advance" ? "manual_cod" : "razorpay"; const created = await rest(config, token, "financial_refunds?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ refund_ref: ref, order_id: orderId, payment_reference: order.razorpay_payment_id || null, amount_paise: amount, reason: String(input.reason || "Approved return"), status, provider, idempotency_ref: input.idempotency_ref || `refund-${orderId}-${ref}`, admin_user_id: user.id }) }); if (!created.ok) { if (/duplicate|unique/i.test(errorMessage(created.data, ""))) return json({ ok: true, duplicate: true }); return json({ ok: false, error: errorMessage(created.data, "Could not record refund") }, 400); } const refund = Array.isArray(created.data) ? created.data[0] : created.data; const history = await rest(config, token, "refund_status_history", { method: "POST", body: JSON.stringify({ refund_id: refund.id, to_status: status, note: "Refund record created; provider action not initiated", admin_user_id: user.id }) }); if (!history.ok) return json({ ok: false, error: errorMessage(history.data, "Could not record refund history") }, 400); const ledger = await rest(config, token, "financial_transactions", { method: "POST", body: JSON.stringify({ transaction_ref: `REFUND-${ref}`, order_id: orderId, transaction_type: "refund", amount_paise: amount, currency: "INR", entry_side: "debit", provider, provider_reference: order.razorpay_payment_id || null, status: "recorded", source: "return_refund", idempotency_ref: `refund-ledger-${ref}`, reason: String(input.reason || "Approved return"), admin_user_id: user.id }) }); if (!ledger.ok && !/duplicate|unique/i.test(errorMessage(ledger.data, ""))) return json({ ok: false, error: errorMessage(ledger.data, "Could not record refund ledger") }, 400); return json({ ok: true, refund, duplicate: false, provider_action_required: true, provider_action: provider === "manual_cod" ? "manual_cod_reconciliation" : "verified_razorpay_refund_required" }, 201); }
  if (path.match(/^\/api\/admin\/orders\/[^/]+\/cancel-with-history$/) && method === "POST") { const orderId = path.split("/")[4]; if (!isUuid(orderId)) return json({ ok: false, error: "Invalid order id" }, 400); const orderResult = await rest(config, token, `orders?id=eq.${orderId}&select=*`); const order = Array.isArray(orderResult.data) ? orderResult.data[0] as OrderRow : null; if (!order) return json({ ok: false, error: "Order not found" }, 404); if (["shipped", "in_transit", "out_for_delivery", "delivered", "rto"].includes(String(order.order_status))) return json({ ok: false, error: "This order cannot be cancelled at its current shipping stage" }, 400); const eligible = ["paid", "advance_paid"].includes(String(order.payment_status)); const inserted = await rest(config, token, "cancellation_history", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_id: orderId, from_status: order.order_status, reason: String((await readBody(request)).reason || "Admin cancellation"), refund_eligible: eligible, admin_user_id: user.id, idempotency_ref: `cancel-${orderId}` }) }); if (!inserted.ok && !/duplicate|unique/i.test(errorMessage(inserted.data, ""))) return json({ ok: false, error: errorMessage(inserted.data, "Could not record cancellation") }, 400); if (inserted.ok) { const updated = await rest(config, token, `orders?id=eq.${orderId}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_status: "cancelled" }) }); if (!updated.ok) return json({ ok: false, error: errorMessage(updated.data, "Could not cancel order") }, 400); } return json({ ok: true, cancelled: true, already: !inserted.ok, refund_eligible: eligible }); }
  if (path === "/api/admin/customers" && method === "GET") { const result = await rest(config, token, "orders?select=*&order=created_at.asc"); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load customers") }, 502); const map = new Map<string, Record<string, unknown>>(); for (const order of (Array.isArray(result.data) ? result.data : []) as OrderRow[]) { const key = order.customer_id ? `user:${order.customer_id}` : (order.email && order.phone ? `guest:${String(order.email).trim().toLowerCase()}|${String(order.phone).replace(/\\D/g, "")}` : `guest-order:${order.id}`); const row = map.get(key) || { customer_key: key, customer_id: order.customer_id || null, name: order.customer_name || "Guest customer", email: order.email || null, phone: order.phone || null, total_orders: 0, completed_orders: 0, total_spending_paise: 0, orders: [] as OrderRow[] }; row.total_orders = Number(row.total_orders) + 1; row.completed_orders = Number(row.completed_orders) + (String(order.order_status) === "delivered" ? 1 : 0); row.total_spending_paise = Number(row.total_spending_paise) + (["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(order.payment_status)) && String(order.order_status) !== "cancelled" ? asNumber(order.total_paise) : 0); (row.orders as OrderRow[]).push(order); row.segment = Number(row.total_orders) >= 2 ? "repeat" : "new"; map.set(key, row); } const rows = [...map.values()]; const search = String(url.searchParams.get("search") || "").toLowerCase(); const filtered = search ? rows.filter((r) => [r.name, r.email, r.phone, r.customer_key].some((v) => String(v || "").toLowerCase().includes(search))) : rows; return json({ ok: true, customers: filtered, total: filtered.length, page: 1, page_size: filtered.length }); }
  if (path === "/api/admin/customers/overview" && method === "GET") { const result = await rest(config, token, "orders?select=id,customer_id,customer_name,email,phone,total_paise,payment_status,order_status"); const orders = (Array.isArray(result.data) ? result.data : []) as OrderRow[]; const keys = new Set(orders.map((o) => o.customer_id ? `user:${o.customer_id}` : (o.email && o.phone ? `guest:${String(o.email).trim().toLowerCase()}|${String(o.phone).replace(/\\D/g, "")}` : `guest-order:${o.id}`))); const paid = orders.filter((o) => ["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(o.payment_status)) && String(o.order_status) !== "cancelled"); const repeat = [...keys].filter((key) => orders.filter((o) => (o.customer_id ? `user:${o.customer_id}` : (o.email && o.phone ? `guest:${String(o.email).trim().toLowerCase()}|${String(o.phone).replace(/\\D/g, "")}` : `guest-order:${o.id}`)) === key).length >= 2).length; return json({ ok: true, metrics: { identifiable_customers: keys.size, new_customers: keys.size - repeat, repeat_customers: repeat, completed_orders: orders.filter((o) => o.order_status === "delivered").length, cancelled_orders: orders.filter((o) => o.order_status === "cancelled").length, average_customer_order_value_paise: paid.length ? Math.round(paid.reduce((s, o) => s + asNumber(o.total_paise), 0) / paid.length) : 0, average_customer_spending_paise: keys.size ? Math.round(paid.reduce((s, o) => s + asNumber(o.total_paise), 0) / keys.size) : 0, repeat_purchase_rate: keys.size ? repeat / keys.size : 0, lifetime_spending_paise: paid.reduce((s, o) => s + asNumber(o.total_paise), 0) } }); }
  if (path === "/api/admin/marketing/overview" && method === "GET") { const [orders, campaigns, usage] = await Promise.all([rest(config, token, "orders?select=id,total_paise,payment_status,order_status,coupon_code,discount_paise"), rest(config, token, "marketing_campaigns?select=id,status"), rest(config, token, "coupon_usage?select=id")]); const rows = Array.isArray(orders.data) ? orders.data as OrderRow[] : []; return json({ ok: true, metrics: { coupon_redemptions: Array.isArray(usage.data) ? usage.data.length : 0, coupon_orders: rows.filter((o) => o.coupon_code).length, coupon_discount_paise: rows.reduce((s, o) => s + asNumber(o.discount_paise), 0), prospect_orders: rows.filter((o) => ["pending", "failed", "advance_pending"].includes(String(o.payment_status))).length, campaigns: Array.isArray(campaigns.data) ? campaigns.data.length : 0 } }); }
  if (path === "/api/admin/campaigns" && method === "GET") { const result = await rest(config, token, "marketing_campaigns?select=*&order=created_at.desc"); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load campaigns") }, 502); return json({ ok: true, campaigns: result.data }); }
  if (path === "/api/admin/campaigns" && method === "POST") { const input = await readBody(request); if (!String(input.name || "").trim()) return json({ ok: false, error: "Campaign name is required" }, 400); const result = await rest(config, token, "marketing_campaigns?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name: String(input.name).trim(), description: String(input.description || ""), campaign_type: String(input.campaign_type || "promotion"), target_segment: input.target_segment || null, status: input.status || "draft", notes: String(input.notes || ""), created_by: user.id }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not create campaign") }, 400); return json({ ok: true, campaign: Array.isArray(result.data) ? result.data[0] : result.data }, 201); }
  const campaignMatch = path.match(/^\/api\/admin\/campaigns\/([^/]+)$/); if (campaignMatch && isUuid(campaignMatch[1]) && method === "PATCH") { const input = await readBody(request); const result = await rest(config, token, `marketing_campaigns?id=eq.${campaignMatch[1]}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ ...input, updated_at: new Date().toISOString(), created_by: user.id }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update campaign") }, 400); return json({ ok: true, campaign: Array.isArray(result.data) ? result.data[0] : result.data }); }
  if (path === "/api/admin/reports" && method === "GET") { const from = url.searchParams.get("from"); const to = url.searchParams.get("to"); const ordersResult = await listOrders(config, token, url); if (!ordersResult.ok) return json({ ok: false, error: errorMessage(ordersResult.data, "Could not load reports") }, 502); const all = (Array.isArray(ordersResult.data) ? ordersResult.data : []) as OrderRow[]; const inRange = (o: OrderRow) => { const date = String(o.created_at || "").slice(0, 10); return (!from || date >= from) && (!to || date <= to); }; const orders = all.filter(inRange); const paid = orders.filter((o) => ["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(String(o.payment_status)) && String(o.order_status) !== "cancelled"); const productMap = new Map<string, Record<string, unknown>>(); for (const order of paid) for (const item of (Array.isArray(order.order_items) ? order.order_items : []) as OrderRow[]) { const key = String(item.product_id || item.name || "unknown"); const row = productMap.get(key) || { product_id: item.product_id || null, title: item.name || "Unknown product", orders: 0, units: 0, gross_paise: 0, discount_paise: 0, net_sales_paise: 0, contribution_paise: 0, stock: 0 }; row.orders = Number(row.orders) + 1; row.units = Number(row.units) + Number(item.quantity || 0); row.gross_paise = Number(row.gross_paise) + asNumber(item.price_paise_snapshot || item.price_paise) * Number(item.quantity || 0); row.discount_paise = Number(row.discount_paise) + asNumber(item.discount_allocated_paise); row.net_sales_paise = Number(row.gross_paise) - Number(row.discount_paise); row.contribution_paise = Number(row.net_sales_paise) - (item.purchase_cost_snapshot_paise == null ? 0 : asNumber(item.purchase_cost_snapshot_paise) * Number(item.quantity || 0)); productMap.set(key, row); } const gross = paid.reduce((s, o) => s + asNumber(o.total_paise), 0); const status: Record<string, number> = {}; for (const o of orders) status[String(o.order_status)] = (status[String(o.order_status)] || 0) + 1; return json({ ok: true, range: { from, to, timezone: "Asia/Kolkata" }, metrics: { gross_order_value_paise: gross, net_sales_paise: gross - orders.reduce((s, o) => s + asNumber(o.discount_paise), 0), confirmed_collections_paise: gross, total_orders: orders.length, completed_orders: orders.filter((o) => o.order_status === "delivered").length, cancelled_orders: orders.filter((o) => o.order_status === "cancelled").length, average_order_value_paise: paid.length ? Math.round(gross / paid.length) : 0, units_sold: [...productMap.values()].reduce((s, p) => s + Number(p.units), 0), recorded_expenses_paise: 0, refunds_paise: 0, contribution_paise: [...productMap.values()].reduce((s, p) => s + Number(p.contribution_paise), 0), contribution_margin: gross ? [...productMap.values()].reduce((s, p) => s + Number(p.contribution_paise), 0) / gross : 0 }, trends: [], product_rows: [...productMap.values()], inventory_rows: [], status_distribution: status, payment_distribution: {}, limitations: ["Worker report fallback includes order-backed metrics; ledger joins require the Express/Supabase reporting path."] }); }
  if (path === "/api/admin/returns" && method === "GET") { const status = url.searchParams.get("status"); const query = `return_requests?select=*,return_items(*),orders(id,customer_name,phone,total_paise,payment_status,razorpay_payment_id,awb,courier)&order=requested_at.desc${status ? `&status=eq.${encodeURIComponent(status)}` : ""}`; const result = await rest(config, token, query); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load returns") }, 502); return json({ ok: true, returns: result.data }); }
  if (path === "/api/admin/returns" && method === "POST") { const input = await readBody(request); const orderId = String(input.order_id || ""); const orderResult = await rest(config, token, `orders?id=eq.${orderId}&select=*,order_items(*)`); const order = Array.isArray(orderResult.data) ? orderResult.data[0] as OrderRow : null; if (!order) return json({ ok: false, error: "Order not found" }, 404); if (!["delivered", "shipped", "in_transit", "out_for_delivery"].includes(String(order.order_status))) return json({ ok: false, error: "This order is not eligible for a return" }, 400); const source = Array.isArray(order.order_items) ? order.order_items.find((x) => String(x.id) === String(input.items?.[0]?.order_item_id)) : null; const qty = Math.max(1, Math.round(Number(input.items?.[0]?.quantity) || 0)); if (!source || qty > Number(source.quantity || 0) || !source.product_id) return json({ ok: false, error: "Return quantity exceeds purchased quantity or product reference is missing" }, 400); const returnResult = await rest(config, token, "return_requests?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_id: orderId, reason: String(input.reason || "Customer return"), notes: String(input.notes || ""), idempotency_ref: input.idempotency_ref || `return-${orderId}-${Date.now()}`, admin_user_id: user.id }) }); if (!returnResult.ok) return json({ ok: false, error: errorMessage(returnResult.data, "Could not create return") }, 400); const created = Array.isArray(returnResult.data) ? returnResult.data[0] : returnResult.data; await rest(config, token, "return_items", { method: "POST", body: JSON.stringify({ return_id: created.id, order_item_id: source.id, product_id: source.product_id, requested_quantity: qty }) }); await rest(config, token, "return_status_history", { method: "POST", body: JSON.stringify({ return_id: created.id, to_status: "requested", note: "Return request created", admin_user_id: user.id }) }); return json({ ok: true, return: created }, 201); }
  if (path === "/api/admin/returns/overview" && method === "GET") { const [r, e, o] = await Promise.all([rest(config, token, "return_requests?select=id,status"), rest(config, token, "delivery_exceptions?select=id,type,status"), rest(config, token, "orders?select=id,order_status")]); const returns = Array.isArray(r.data) ? r.data : []; const exceptions = Array.isArray(e.data) ? e.data : []; const orders = Array.isArray(o.data) ? o.data : []; return json({ ok: true, metrics: { requested: returns.filter((x) => x.status === "requested").length, inspection_pending: returns.filter((x) => ["approved", "received"].includes(String(x.status))).length, refund_pending: returns.filter((x) => x.status === "refund_pending").length, refunded: returns.filter((x) => x.status === "refunded").length, open_ndr: exceptions.filter((x) => x.type === "ndr" && x.status !== "resolved").length, open_rto: exceptions.filter((x) => x.type === "rto" && !["resolved", "inspected"].includes(String(x.status))).length, cancelled: orders.filter((x) => x.order_status === "cancelled").length } }); }
  const returnMatch = path.match(/^\/api\/admin\/returns\/([^/]+)(?:\/(inspect))?$/); if (returnMatch && isUuid(returnMatch[1])) { const id = returnMatch[1]; if (returnMatch[2] === "inspect" && method === "POST") { const input = await readBody(request); const result = await rest(config, token, "rpc/complete_return_inspection", { method: "POST", body: JSON.stringify({ p_return_id: id, p_admin_user_id: user.id, p_items: input.items || [] }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not complete inspection") }, 400); return json({ ok: true, result: result.data }); } if (!returnMatch[2] && method === "PATCH") { const input = await readBody(request); const status = String(input.status || ""); if (!["requested", "approved", "rejected", "received", "inspected", "refund_pending", "refunded", "closed"].includes(status)) return json({ ok: false, error: "Invalid return status" }, 400); const current = await rest(config, token, `return_requests?id=eq.${id}&select=status`); const previous = Array.isArray(current.data) ? current.data[0]?.status : null; const result = await rest(config, token, `return_requests?id=eq.${id}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status, notes: input.notes || "", admin_user_id: user.id, ...(status === "approved" ? { approved_at: new Date().toISOString() } : {}) }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update return") }, 400); if (status === "approved") { const items = await rest(config, token, `return_items?return_id=eq.${id}&select=id,requested_quantity`); for (const item of (Array.isArray(items.data) ? items.data : [])) { const approved = input.approved_quantities?.[item.id] == null ? item.requested_quantity : Math.max(0, Math.round(Number(input.approved_quantities[item.id]) || 0)); if (approved > Number(item.requested_quantity || 0)) return json({ ok: false, error: "Approved quantity cannot exceed requested quantity" }, 400); await rest(config, token, `return_items?id=eq.${item.id}`, { method: "PATCH", body: JSON.stringify({ approved_quantity: approved }) }); } } await rest(config, token, "return_status_history", { method: "POST", body: JSON.stringify({ return_id: id, from_status: previous, to_status: status, note: input.note || "", admin_user_id: user.id }) }); return json({ ok: true, return: Array.isArray(result.data) ? result.data[0] : result.data }); } }
  if (path === "/api/admin/exceptions" && method === "GET") { const type = url.searchParams.get("type"); const status = url.searchParams.get("status"); const query = `delivery_exceptions?select=*,orders(id,customer_name,phone,awb,courier,order_status)&order=created_at.desc${type ? `&type=eq.${type}` : ""}${status ? `&status=eq.${status}` : ""}`; const result = await rest(config, token, query); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load exceptions") }, 502); return json({ ok: true, exceptions: result.data }); }
  if (path === "/api/admin/exceptions" && method === "POST") { const input = await readBody(request); const type = input.type === "rto" ? "rto" : "ndr"; if (!input.order_id || !String(input.reason || "").trim()) return json({ ok: false, error: "Order and reason are required" }, 400); const result = await rest(config, token, "delivery_exceptions?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_id: input.order_id, type, provider_status: input.provider_status || null, reason: String(input.reason), status: input.status || "open", provider_reference: input.provider_reference || null, idempotency_ref: input.idempotency_ref || `exception-${type}-${input.order_id}-${Date.now()}`, admin_user_id: user.id }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not create exception") }, 400); return json({ ok: true, exception: Array.isArray(result.data) ? result.data[0] : result.data }, 201); }
  const exceptionMatch = path.match(/^\/api\/admin\/exceptions\/([^/]+)$/); if (exceptionMatch && isUuid(exceptionMatch[1]) && method === "PATCH") { const input = await readBody(request); const status = String(input.status || "resolved"); const result = await rest(config, token, `delivery_exceptions?id=eq.${exceptionMatch[1]}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status, resolution_note: input.resolution_note || "", customer_contacted_at: input.customer_contacted ? new Date().toISOString() : null, resolved_at: ["resolved", "received", "inspected"].includes(status) ? new Date().toISOString() : null, admin_user_id: user.id }) }); if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update exception") }, 400); return json({ ok: true, exception: Array.isArray(result.data) ? result.data[0] : result.data }); }

  if (path === "/api/admin/categories" && method === "GET") {
    const result = await rest(config, token, "categories?select=*&order=sort_order.asc,name.asc");
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load categories") }, 502);
    return json({ ok: true, categories: result.data });
  }

  if (path === "/api/admin/categories" && method === "POST") {
    const row = categoryRow(await readBody(request), true);
    if (!String(row.name || "").trim()) return json({ ok: false, error: "name is required" }, 400);
    const result = await rest(config, token, "categories?select=*", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(row),
    });
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not create category") }, 400);
    return json({ ok: true, category: Array.isArray(result.data) ? result.data[0] : result.data }, 201);
  }

  const categoryMatch = path.match(/^\/api\/admin\/categories\/([^/]+)$/);
  const categoryId = categoryMatch?.[1];
  if (categoryId && isUuid(categoryId)) {
    const id = categoryId;
    if (method === "PATCH") {
      const row = categoryRow(await readBody(request), false);
      const result = await rest(config, token, `categories?id=eq.${id}&select=*`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
      });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update category") }, 400);
      const category = Array.isArray(result.data) ? result.data[0] : null;
      if (!category) return json({ ok: false, error: "Category not found" }, 404);
      return json({ ok: true, category });
    }
    if (method === "DELETE") {
      const categoryResult = await rest(config, token, `categories?id=eq.${id}&select=slug`);
      if (!categoryResult.ok) return json({ ok: false, error: errorMessage(categoryResult.data, "Could not load category") }, 502);
      const category = Array.isArray(categoryResult.data)
        ? (categoryResult.data[0] as Record<string, unknown> | undefined)
        : null;
      if (!category) return json({ ok: false, error: "Category not found" }, 404);
      const used = await rest(config, token, `products?category=eq.${encodeURIComponent(String(category.slug))}&select=id&limit=1`);
      if (!used.ok) return json({ ok: false, error: errorMessage(used.data, "Could not check books") }, 502);
      if (Array.isArray(used.data) && used.data.length > 0) {
        const result = await rest(config, token, `categories?id=eq.${id}&select=*`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ active: false }),
        });
        if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not deactivate category") }, 400);
        return json({ ok: true, deleted: false, soft: true, category: Array.isArray(result.data) ? result.data[0] : null });
      }
      const result = await rest(config, token, `categories?id=eq.${id}`, { method: "DELETE" });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not delete category") }, 400);
      return json({ ok: true, deleted: true, soft: false });
    }
  }

  if (path === "/api/admin/products" && method === "GET") {
    const result = await rest(config, token, "products?select=*&order=created_at.desc");
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load products") }, 502);
    return json({ ok: true, products: result.data });
  }

  if (path === "/api/admin/inventory" && method === "GET") {
    const result = await rest(config, token, "products?select=id,name,slug,sku,isbn,stock,reserved_stock,damaged_stock,low_stock_threshold,purchase_cost_paise,active&order=name.asc");
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load inventory") }, 502);
    return json({ ok: true, inventory: result.data });
  }
  if (path === "/api/admin/inventory/movements" && method === "GET") {
    const productId = url.searchParams.get("product_id");
    const query = `inventory_movements?select=*,products(name,sku)&order=created_at.desc&limit=200${productId ? `&product_id=eq.${encodeURIComponent(productId)}` : ""}`;
    const result = await rest(config, token, query);
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load inventory history") }, 502);
    return json({ ok: true, movements: result.data });
  }
  if (path === "/api/admin/inventory/adjust" && method === "POST") {
    const input = await readBody(request);
    const result = await rest(config, token, "rpc/adjust_inventory", { method: "POST", body: JSON.stringify({
      p_product_id: input.product_id, p_delta: Math.trunc(Number(input.quantity_change)), p_movement_type: input.movement_type || (Number(input.quantity_change) > 0 ? "adjustment_in" : "adjustment_out"), p_reason: String(input.reason || ""), p_order_id: input.order_id || null, p_idempotency_key: input.idempotency_key || crypto.randomUUID(), p_admin_user_id: user.id,
    }) });
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not adjust inventory") }, 400);
    return json({ ok: true, ...(result.data as Record<string, unknown>) });
  }

  if (path === "/api/admin/products" && method === "POST") {
    const input = await readBody(request);
    const row = productRow(input, true);
    if (!String(row.name || "").trim()) return json({ ok: false, error: "name is required" }, 400);
    const result = await rest(config, token, "products?select=*", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(row),
    });
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not create product") }, 400);
    const product = Array.isArray(result.data) ? result.data[0] : result.data;
    return json({ ok: true, product }, 201);
  }

  if (path === "/api/admin/products/upload" && method === "POST") {
    return uploadImage(request, config, token, "product-images");
  }

  const productMatch = path.match(/^\/api\/admin\/products\/([^/]+)$/);
  const productId = productMatch?.[1];
  if (productId && isUuid(productId)) {
    const id = productId;
    if (method === "PATCH") {
      const row = productRow(await readBody(request), false);
      const result = await rest(config, token, `products?id=eq.${id}&select=*`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
      });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update product") }, 400);
      const product = Array.isArray(result.data) ? result.data[0] : null;
      if (!product) return json({ ok: false, error: "Product not found" }, 404);
      return json({ ok: true, product });
    }
    if (method === "DELETE") {
      const used = await rest(config, token, `order_items?product_id=eq.${id}&select=id&limit=1`);
      if (!used.ok) return json({ ok: false, error: errorMessage(used.data, "Could not check past orders") }, 502);
      if (Array.isArray(used.data) && used.data.length > 0) {
        const result = await rest(config, token, `products?id=eq.${id}&select=*`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ active: false }),
        });
        if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not deactivate product") }, 400);
        return json({ ok: true, deleted: false, soft: true, product: Array.isArray(result.data) ? result.data[0] : null });
      }
      const result = await rest(config, token, `products?id=eq.${id}`, { method: "DELETE" });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not delete product") }, 400);
      return json({ ok: true, deleted: true, soft: false });
    }
  }

  if (path === "/api/admin/orders" && method === "GET") {
    const orders = await listOrders(config, token, url);
    if (!orders.ok) return json({ ok: false, error: errorMessage(orders.data, "Could not load orders") }, 502);
    return json({ ok: true, orders: orders.data, total: orders.total, page: orders.page, page_size: orders.page_size });
  }

  if (path === "/api/admin/orders/bulk" && method === "POST") {
    const input = await readBody(request);
    const ids = [...new Set((Array.isArray(input.order_ids) ? input.order_ids : []).map(String).filter((id) => isUuid(id)))];
    const action = String(input.action || "");
    const operationRef = String(input.operation_ref || crypto.randomUUID());
    if (!ids.length || ids.length > 50) return json({ ok: false, error: "Select between 1 and 50 valid orders" }, 400);
    if (!['accept', 'pack', 'dispatch', 'assign_courier', 'refresh_tracking', 'print_labels', 'cancel'].includes(action)) return json({ ok: false, error: "Unsupported bulk action" }, 400);
    const results: Array<Record<string, unknown>> = [];
    for (let index = 0; index < ids.length; index += 2) {
      const chunk = ids.slice(index, index + 2);
      const settled = await Promise.allSettled(chunk.map(async (id) => {
        const route = action === "dispatch" ? "pack" : action === "assign_courier" ? "accept" : action;
        const response = await publicAdminResponse(new Request(new URL(`/api/admin/orders/${id}/${route}`, request.url), { method: route === "label" ? "GET" : "POST", headers: { authorization: request.headers.get("authorization") || "", "content-type": "application/json" }, body: route === "label" ? undefined : JSON.stringify({ pickup_date: input.pickup_date, reason: input.reason }) }), env);
        const data = response ? await response.json().catch(() => ({})) as Record<string, unknown> : {};
        return response && response.ok ? { order_id: id, status: "success", ...(route === "label" ? { label: data.label } : {}) } : { order_id: id, status: "failed", reason: String(data.error || "Operation failed").slice(0, 240) };
      }));
      settled.forEach((item, itemIndex) => results.push(item.status === "fulfilled" ? item.value : { order_id: chunk[itemIndex], status: "failed", reason: String(item.reason instanceof Error ? item.reason.message : "Operation failed").slice(0, 240) }));
    }
    const summary = { success: results.filter((r) => r.status === "success").length, failed: results.filter((r) => r.status === "failed").length, skipped: 0 };
    await rest(config, token, "admin_activity_logs", { method: "POST", body: JSON.stringify({ admin_user_id: user.id, action: `orders.bulk.${action}`, entity_type: "order_batch", entity_id: operationRef, correlation_ref: operationRef, reason: input.reason || null, updated_value: { order_ids: ids, results, summary } }) });
    return json({ ok: true, operation_ref: operationRef, action, results, summary });
  }

  if (path === "/api/admin/orders/export.csv" && method === "GET") {
    const orders = await listOrders(config, token, url);
    if (!orders.ok) return json({ ok: false, error: errorMessage(orders.data, "Could not export orders") }, 502);
    return new Response(ordersCsv(orders.data as OrderRow[]), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=orders.csv",
      },
    });
  }

  const orderAction = path.match(/^\/api\/admin\/orders\/([^/]+)(?:\/(accept|couriers|pack|schedule|label|track|cancel|ship|cod-remit|refund-advance))?$/);
  const routeOrderId = orderAction?.[1] ? decodeURIComponent(orderAction[1]) : "";
  if (routeOrderId && (isUuid(routeOrderId) || /^[A-Za-z0-9_-]+$/.test(routeOrderId))) {
    let id = routeOrderId;
    if (!isUuid(id)) {
      const requestedOrderNumber = url.searchParams.get("order_number") || id;
      const byOrderNumber = await rest(config, token, `orders?order_number=eq.${encodeURIComponent(requestedOrderNumber)}&select=id&limit=1`);
      const match = Array.isArray(byOrderNumber.data) ? byOrderNumber.data[0] as { id?: string } | undefined : undefined;
      if (match?.id && isUuid(String(match.id))) id = String(match.id);
      else {
        const byAddressNumber = await rest(config, token, `orders?address->>order_number=eq.${encodeURIComponent(requestedOrderNumber)}&select=id&limit=1`);
        const addressMatch = Array.isArray(byAddressNumber.data) ? byAddressNumber.data[0] as { id?: string } | undefined : undefined;
        if (addressMatch?.id && isUuid(String(addressMatch.id))) id = String(addressMatch.id);
      }
    }
    if (!isUuid(id)) return json({ ok: false, error: "Order not found" }, 404);
    const action = orderAction[2];
    if (!action && method === "GET") {
      const result = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`);
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load order") }, 502);
      const order = Array.isArray(result.data) ? result.data[0] : null;
      if (!order) return json({ ok: false, error: "Order not found" }, 404);
      return json({ ok: true, order: hydrateOrder(order as OrderRow) });
    }
    if (!action && method === "PATCH") {
      const input = await readBody(request);
      const allowed = [
        "order_status",
        "tracking_number",
        "courier",
        "payment_status",
        "awb",
        "tracking_url",
        "label_url",
        "shipping_charge",
        "weight_grams",
        "advance_refund_status",
        "cod_status",
        "cod_remitted_at",
        "cod_amount_paise",
        "shipmozo_order_id",
        "shipmozo_reference_id",
        "lr_number",
        "courier_id",
        "courier_cost",
        "pickup_date",
        "accepted_at",
        "packed_at",
      ];
      const updates: Record<string, unknown> = {};
      for (const key of allowed) {
        if (input[key] !== undefined) updates[key] = input[key];
      }
      for (const key of ["courier", "tracking_number", "tracking_url"]) {
        if (updates[key] !== undefined) {
          const value = String(updates[key] ?? "").trim().slice(0, key === "tracking_url" ? 500 : 120);
          updates[key] = value || null;
        }
      }
      if (updates["tracking_url"] && !/^https?:\/\/\S+$/i.test(String(updates["tracking_url"]))) {
        return json({ ok: false, error: "Tracking link must start with http:// or https://" }, 400);
      }
      const result = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(updates),
      });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update order") }, 400);
      const order = Array.isArray(result.data) ? result.data[0] : null;
      if (!order) return json({ ok: false, error: "Order not found" }, 404);
      return json({ ok: true, order: hydrateOrder(order as OrderRow) });
    }
    if (action === "cod-remit" && method === "POST") {
      const result = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          payment_status: "cod_remitted",
          cod_status: "remitted",
          cod_remitted_at: new Date().toISOString(),
        }),
      });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not mark COD remitted") }, 400);
      const order = Array.isArray(result.data) ? result.data[0] : null;
      return json({ ok: true, order: order ? hydrateOrder(order as OrderRow) : null });
    }
    if (action === "accept" && method === "POST") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*,products(weight_grams,length,breadth,height))`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source) return json({ ok: false, error: errorMessage(loaded.data, "Could not load order") }, 502);
      if (!["paid", "advance_paid", "cod_collected_pending_remittance"].includes(String(source.payment_status))) {
        return json({ ok: false, error: "Payment must be confirmed before shipping" }, 400);
      }
      if (source.awb || String(source.order_status) === "waiting_to_be_packed") {
        return json({ ok: true, order: hydrateOrder(source), alreadyAccepted: true });
      }
      try {
        const input = await readBody(request);
        const requestedCourierId = input.courier_id == null ? undefined : Number(input.courier_id);
        const shipment = await acceptShipment(runtimeEnv(), hydrateOrder(source) as ShipmozoOrder, requestedCourierId);
        const saved = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ ...shipment, accepted_at: new Date().toISOString() }),
        });
        if (!saved.ok) return json({ ok: false, error: errorMessage(saved.data, "Could not save shipment") }, 400);
        return json({ ok: true, order: Array.isArray(saved.data) ? hydrateOrder(saved.data[0] as OrderRow) : null });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not create shipment";
        const status = /not configured/i.test(message) ? 503 : /no serviceable/i.test(message) ? 400 : 502;
        console.error("[admin/orders/accept]", message);
        return json({ ok: false, error: message }, status);
      }
    }
    if (action === "couriers" && method === "GET") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*,products(weight_grams,length,breadth,height))`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source) return json({ ok: false, error: errorMessage(loaded.data, "Could not load order") }, 502);
      if (!["paid", "advance_paid", "cod_collected_pending_remittance"].includes(String(source.payment_status))) return json({ ok: false, error: "Payment must be confirmed before calculating courier rates" }, 400);
      try {
        const quote = await quoteShipment(runtimeEnv(), hydrateOrder(source) as ShipmozoOrder);
        if (!source.shipmozo_order_id && quote.shipmozo_order_id) {
          await rest(config, token, `orders?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ shipmozo_order_id: quote.shipmozo_order_id }) });
        }
        return json({ ok: true, ...quote });
      }
      catch (error) { return json({ ok: false, error: error instanceof Error ? error.message : "Could not calculate courier rates" }, 502); }
    }
    if (action === "cancel" && method === "POST") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=order_status,shipmozo_order_id,awb,order_items(*)`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source) return json({ ok: false, error: errorMessage(loaded.data, "Could not load order") }, 502);
      if (["shipped", "in_transit", "out_for_delivery", "delivered", "rto"].includes(String(source.order_status))) {
        return json({ ok: false, error: "Shipped or delivered orders cannot be cancelled here" }, 400);
      }
      if (source.shipmozo_order_id && source.awb) {
        try {
          await cancelShipment(runtimeEnv(), String(source.shipmozo_order_id), String(source.awb));
        } catch (error) {
          return json({ ok: false, error: error instanceof Error ? error.message : "Could not cancel courier shipment" }, 502);
        }
      }
      const saved = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_status: "cancelled" }),
      });
      if (!saved.ok) return json({ ok: false, error: errorMessage(saved.data, "Could not cancel order") }, 400);
      return json({ ok: true, order: Array.isArray(saved.data) ? hydrateOrder(saved.data[0] as OrderRow) : null });
    }
    if ((action === "pack" || action === "schedule") && method === "POST") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source) return json({ ok: false, error: errorMessage(loaded.data, "Could not load order") }, 502);
      if (String(source.order_status) !== "waiting_to_be_packed") return json({ ok: false, error: "Accept the order before packing" }, 400);
      const input = await readBody(request);
      const date = String(input.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
      let pickup: Record<string, unknown> = {};
      try {
        pickup = await scheduleShipmentPickup(runtimeEnv(), String(source.shipmozo_order_id || ""));
      } catch (error) {
        return json({ ok: false, error: error instanceof Error ? error.message : "Could not schedule pickup" }, 502);
      }
      const saved = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          ...pickup,
          tracking_number: pickup.awb || source.tracking_number,
          order_status: "waiting_to_be_picked",
          pickup_date: date,
          packed_at: new Date().toISOString(),
        }),
      });
      if (!saved.ok) return json({ ok: false, error: errorMessage(saved.data, "Could not save packing status") }, 400);
      return json({ ok: true, order: Array.isArray(saved.data) ? hydrateOrder(saved.data[0] as OrderRow) : null });
    }
    if (action === "label" && method === "GET") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=awb`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source?.awb) return json({ ok: false, error: "An AWB is required before printing the label" }, 400);
      try {
        return json({ ok: true, label: await getShipmentLabel(runtimeEnv(), String(source.awb)) });
      } catch (error) {
        return json({ ok: false, error: error instanceof Error ? error.message : "Could not load label" }, 502);
      }
    }
    if (action === "track" && method === "POST") {
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=awb,order_status`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source?.awb) return json({ ok: false, error: "An AWB is required before tracking" }, 400);
      try {
        const tracking = await trackShipment(runtimeEnv(), String(source.awb));
        const status = normalizedTrackingStatus(tracking, String(source.order_status || "waiting_to_be_picked"));
        const saved = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`, {
          method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_status: status }),
        });
        if (!saved.ok) return json({ ok: false, error: errorMessage(saved.data, "Could not update courier status") }, 400);
        return json({ ok: true, tracking, order: Array.isArray(saved.data) ? hydrateOrder(saved.data[0] as OrderRow) : null });
      } catch (error) {
        return json({ ok: false, error: error instanceof Error ? error.message : "Could not sync courier status" }, 502);
      }
    }
    if (action === "ship" && method === "POST") {
      return json({ ok: false, error: "Use Accept order, then Pack or Pack & schedule." }, 400);
    }
    if (action === "refund-advance" && method === "POST") {
      return json(
        { ok: false, error: "Refund action is unavailable." },
        501,
      );
    }
  }

  if (path === "/api/admin/settings" && method === "GET") {
    const result = await rest(config, token, "store_settings?select=key,value");
    if (!result.ok) {
      if (missingTable(result.data)) return json({ ok: true, settings: SETTING_DEFAULTS });
      return json({ ok: false, error: errorMessage(result.data, "Could not load settings") }, 502);
    }
    const raw: Record<string, unknown> = {};
    if (Array.isArray(result.data)) {
      for (const row of result.data) {
        if (row && typeof row === "object" && "key" in row) {
          raw[String((row as { key: unknown }).key)] = (row as { value: unknown }).value;
        }
      }
    }
    return json({ ok: true, settings: normalizeSettings(raw) });
  }

  if (path === "/api/admin/settings" && method === "PUT") {
    const current = await rest(config, token, "store_settings?select=key,value");
    if (!current.ok && missingTable(current.data)) {
      return json(
        {
          ok: false,
          error: "Settings table is missing. Run supabase/migrations/004_cod_advance.sql in the Supabase SQL editor.",
        },
        400,
      );
    }
    const raw: Record<string, unknown> = { ...SETTING_DEFAULTS };
    if (current.ok && Array.isArray(current.data)) {
      for (const row of current.data) {
        if (row && typeof row === "object" && "key" in row) {
          raw[String((row as { key: unknown }).key)] = (row as { value: unknown }).value;
        }
      }
    }
    const next = normalizeSettings({ ...raw, ...(await readBody(request)) });
    if (next.cod_advance_paise < 100) return json({ ok: false, error: "COD advance must be at least ₹1" }, 400);
    if (next.cod_max_order_paise != null && next.cod_max_order_paise <= next.cod_advance_paise) {
      return json({ ok: false, error: "COD maximum must be above the advance" }, 400);
    }
    if (next.cod_terms.length < 10) return json({ ok: false, error: "COD terms need at least 10 characters" }, 400);
    const rows = Object.entries(next).map(([key, value]) => ({ key, value }));
    const saved = await rest(config, token, "store_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(rows),
    });
    if (!saved.ok) {
      return json(
        {
          ok: false,
          error: missingTable(saved.data)
            ? "Settings table is missing. Run supabase/migrations/004_cod_advance.sql in the Supabase SQL editor."
            : errorMessage(saved.data, "Could not save settings"),
        },
        400,
      );
    }
    return json({ ok: true, settings: next });
  }

  if (path === "/api/admin/coupons" && method === "GET") {
    const result = await listCoupons();
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not load coupons") }, result.status === 503 ? 503 : 502);
    return json({ ok: true, coupons: Array.isArray(result.data) ? result.data : [] });
  }

  if (path === "/api/admin/coupons" && method === "POST") {
    const config = serviceConfig();
    if (!config) return json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, 503);
    const parsed = couponWrite(await readBody(request));
    if ("error" in parsed) return json({ ok: false, error: parsed.error }, 400);
    const result = await rest(config, config.key, "coupons?select=*", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(parsed.row),
    });
    if (!result.ok) {
      const error = duplicateCoupon(result.data) ? "This coupon code already exists" : errorMessage(result.data, "Could not create coupon");
      return json({ ok: false, error }, 400);
    }
    const coupon = Array.isArray(result.data) ? result.data[0] : result.data;
    return json({ ok: true, coupon }, 201);
  }

  if (path === "/api/admin/reviews" && method === "POST") {
    const parsed = reviewRow(await readBody(request));
    if ("error" in parsed) return json({ ok: false, error: parsed.error }, 400);
    const result = await rest(config, token, "reviews?select=*,products(id,slug,name)", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(parsed.row),
    });
    if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not create review") }, 400);
    const review = Array.isArray(result.data) ? result.data[0] : null;
    return json({ ok: true, review: review ? shapeReview(review as Record<string, unknown>) : null }, 201);
  }

  if (path === "/api/admin/reviews/upload" && method === "POST") {
    return uploadImage(request, config, token, "review-images");
  }

  const reviewMatch = path.match(/^\/api\/admin\/reviews\/([^/]+)$/);
  const reviewId = reviewMatch?.[1];
  if (reviewId && isUuid(reviewId)) {
    const id = reviewId;
    if (method === "PATCH") {
      const existing = await rest(config, token, `reviews?id=eq.${id}&select=*`);
      const current = existing.ok && Array.isArray(existing.data) ? existing.data[0] : null;
      if (!current || typeof current !== "object") return json({ ok: false, error: "Review not found" }, 404);
      const parsed = reviewRow({ ...(current as Record<string, unknown>), ...(await readBody(request)) });
      if ("error" in parsed) return json({ ok: false, error: parsed.error }, 400);
      const result = await rest(config, token, `reviews?id=eq.${id}&select=*,products(id,slug,name)`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(parsed.row),
      });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not update review") }, 400);
      const review = Array.isArray(result.data) ? result.data[0] : null;
      const body = parsed.row as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(body, "published")) await rest(config, token, "review_moderation_history", { method: "POST", body: JSON.stringify({ review_id: id, from_published: current.published, to_published: Boolean(body.published), reason: String((body as Record<string, unknown>).moderation_reason || ""), admin_user_id: user.id }) });
      return json({ ok: true, review: review ? shapeReview(review as Record<string, unknown>) : null });
    }
    if (method === "DELETE") {
      const result = await rest(config, token, `reviews?id=eq.${id}`, { method: "DELETE" });
      if (!result.ok) return json({ ok: false, error: errorMessage(result.data, "Could not delete review") }, 400);
      return json({ ok: true, deleted: true });
    }
  }

  return json({ ok: false, error: "Not found" }, 404);
}
