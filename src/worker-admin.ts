import { publicSupabaseFromEnv } from "./worker-catalog";
import { runtimeEnv } from "./worker-env";
import {
  acceptShipment,
  cancelShipment,
  getShipmentLabel,
  scheduleShipmentPickup,
  trackShipment,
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
  return { ok: response.ok, status: response.status, data };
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
  return [order.id, order.customer_name, order.phone, order.email, order.razorpay_order_id].some(
    (value) => typeof value === "string" && value.toLowerCase().includes(s),
  );
}

async function listOrders(config: PublicSupabase, token: string, url: URL) {
  const params = new URLSearchParams({ select: "*,order_items(*)", order: "created_at.desc" });
  const status = url.searchParams.get("status");
  const paymentStatus = url.searchParams.get("payment_status");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (status) params.set("order_status", `eq.${status}`);
  if (paymentStatus) params.set("payment_status", `eq.${paymentStatus}`);
  if (from) params.append("created_at", `gte.${from}`);
  if (to) params.append("created_at", `lte.${to}`);

  let result = await rest(config, token, `orders?${params.toString()}`);
  if (!result.ok) {
    const fallback = new URLSearchParams(params);
    fallback.set("select", "*");
    result = await rest(config, token, `orders?${fallback.toString()}`);
  }
  if (!result.ok) return result;
  const q = url.searchParams.get("q") || "";
  const rows = (Array.isArray(result.data) ? result.data : []).map((row) => hydrateOrder(row as OrderRow));
  return { ...result, data: q ? rows.filter((row) => matchesQuery(row, q)) : rows };
}

function dashboardStats(orders: OrderRow[]) {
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
    totalOrders: orders.length,
    paidOrders: paid.length,
    pendingOrders: pending.length,
    totalRevenuePaise: revenue + advanceRevenue,
    codToCollectPaise: codToCollect.reduce((sum, order) => sum + asNumber(order.balance_due_paise), 0),
    codToCollectCount: codToCollect.length,
    codRemittancePendingPaise: codRemittance.reduce((sum, order) => sum + asNumber(order.balance_due_paise), 0),
    codRemittancePendingCount: codRemittance.length,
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
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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

  if (path === "/api/admin/stats" && method === "GET") {
    const orders = await listOrders(config, token, new URL(request.url));
    if (!orders.ok) return json({ ok: false, error: errorMessage(orders.data, "Could not load orders") }, 502);
    return json({ ok: true, ...dashboardStats(orders.data as OrderRow[]) });
  }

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

  if (path === "/api/admin/products" && method === "POST") {
    const input = await readBody(request);
    const row = productRow(input, true);
    if (!String(row.name || "").trim()) return json({ ok: false, error: "name is required" }, 400);
    console.log("[admin/products] supabase payload", row);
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
      console.log("[admin/products] supabase payload", { id, ...row });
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
    return json({ ok: true, orders: orders.data });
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

  const orderAction = path.match(/^\/api\/admin\/orders\/([^/]+)(?:\/(accept|pack|schedule|label|track|cancel|ship|cod-remit|refund-advance))?$/);
  const orderId = orderAction?.[1];
  if (orderId && isUuid(orderId)) {
    const id = orderId;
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
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=*,order_items(*)`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source) return json({ ok: false, error: errorMessage(loaded.data, "Could not load order") }, 502);
      if (!["paid", "advance_paid", "cod_collected_pending_remittance"].includes(String(source.payment_status))) {
        return json({ ok: false, error: "Payment must be confirmed before shipping" }, 400);
      }
      if (source.shipmozo_order_id || source.awb || String(source.order_status) === "waiting_to_be_packed") {
        return json({ ok: true, order: hydrateOrder(source), alreadyAccepted: true });
      }
      try {
        const shipment = await acceptShipment(runtimeEnv(), hydrateOrder(source) as ShipmozoOrder);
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
      const loaded = await rest(config, token, `orders?id=eq.${id}&select=awb`);
      const source = Array.isArray(loaded.data) ? (loaded.data[0] as OrderRow | undefined) : undefined;
      if (!loaded.ok || !source?.awb) return json({ ok: false, error: "An AWB is required before tracking" }, 400);
      try {
        const tracking = await trackShipment(runtimeEnv(), String(source.awb));
        const raw = String(tracking.current_status || "").toLowerCase();
        const status = raw.includes("delivered") ? "delivered" : raw.includes("picked") ? "shipped" : raw.includes("out for delivery") || raw.includes("in transit") ? "shipped" : "waiting_to_be_picked";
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
