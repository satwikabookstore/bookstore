import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";
import { reduceStock } from "./productStore.js";
import { getSettings } from "./settingsStore.js";

const COD_COLUMNS = [
  "payment_mode",
  "advance_paise",
  "balance_due_paise",
  "cod_amount_paise",
  "advance_refund_status",
  "cod_status",
  "cod_remitted_at",
  "idempotency_key",
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PATH = path.join(__dirname, "data", "store-orders.json");

/** Public-facing code customers use on /track-order (e.g. SN-A1B2C3). */
export function makeOrderNumber() {
  return `SN-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function publicOrderNumber(order) {
  if (!order) return null;
  if (order.order_number) return String(order.order_number).toUpperCase();
  if (order.address?.order_number) return String(order.address.order_number).toUpperCase();
  return `SN-${String(order.id).replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

function ensureLocal() {
  const dir = path.dirname(LOCAL_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(LOCAL_PATH)) fs.writeFileSync(LOCAL_PATH, "[]", "utf8");
}

function readLocal() {
  ensureLocal();
  try {
    return JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8"));
  } catch {
    return [];
  }
}

function writeLocal(rows) {
  ensureLocal();
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(rows, null, 2), "utf8");
}

function withoutCodColumns(row) {
  const copy = { ...row };
  for (const key of COD_COLUMNS) delete copy[key];
  return copy;
}

function isMissingColumnError(error) {
  return /column .* does not exist|schema cache|Could not find/i.test(error?.message || "");
}

function isLegacyWriteError(error) {
  return isMissingColumnError(error) || /check constraint/i.test(error?.message || "");
}

/** Old databases only allow pending, paid, and failed. */
function legacyPaymentStatus(status) {
  if (status === "advance_pending") return "pending";
  if (status === "expired") return "failed";
  if (["advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(status)) return "paid";
  return status;
}

function codSnapshot(row) {
  return {
    payment_mode: row.payment_mode,
    payment_status: row.payment_status,
    advance_paise: row.advance_paise || 0,
    balance_due_paise: row.balance_due_paise || 0,
    cod_amount_paise: row.cod_amount_paise || 0,
    advance_refund_status: row.advance_refund_status || "not_required",
    cod_status: row.cod_status || "none",
    cod_remitted_at: row.cod_remitted_at || null,
  };
}

/** Keep COD details in address.cod when the COD columns are not in the database yet. */
function legacyCodRow(row) {
  const copy = withoutCodColumns(row);
  copy.payment_status = legacyPaymentStatus(row.payment_status);
  if (row.payment_mode === "cod_advance") copy.payment_method = "cod_advance";
  copy.address = { ...(copy.address || {}), cod: codSnapshot(row) };
  return copy;
}

/** Read COD fields from columns, or from address.cod on databases that predate the migration. */
export function hydrateOrder(order) {
  if (!order) return order;
  const embedded = order.address?.cod;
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

/**
 * Create pending order + items from server-priced cart.
 * @param {{ customer, address, totals, payment_method?, payment? }} payload
 */
export async function createCheckoutOrder({ customer, address, totals, payment_method = "razorpay", payment = {} }) {
  const orderNumber = makeOrderNumber();
  const shippingCharge = Number(payment.shipping_charge_paise ?? totals.shippingChargePaise) || 0;
  const orderTotal =
    payment.order_total_paise != null
      ? Math.max(0, Math.round(Number(payment.order_total_paise)))
      : Number(totals.amountInrPaise) + Math.max(0, shippingCharge);
  const paymentMode = payment.payment_mode === "cod_advance" ? "cod_advance" : "prepaid";
  const row = {
    customer_name: String(customer.name || "").trim(),
    phone: String(customer.phone || "").trim(),
    email: String(customer.email || "").trim(),
    address: {
      ...(address || {}),
      order_number: orderNumber,
      ...(payment.coupon_code
        ? { coupon_code: payment.coupon_code, discount_paise: Math.max(0, Math.round(Number(payment.discount_paise) || 0)) }
        : {}),
    },
    ...(payment.coupon_code
      ? {
          coupon_code: payment.coupon_code,
          discount_paise: Math.max(0, Math.round(Number(payment.discount_paise) || 0)),
        }
      : {}),
    total_paise: orderTotal,
    currency: "INR",
    payment_status: payment.payment_status || (paymentMode === "cod_advance" ? "advance_pending" : "pending"),
    order_status: "pending",
    razorpay_order_id: null,
    razorpay_payment_id: null,
    payment_method,
    payment_mode: paymentMode,
    advance_paise: Math.max(0, Math.round(Number(payment.advance_paise) || 0)),
    balance_due_paise: Math.max(0, Math.round(Number(payment.balance_due_paise) || 0)),
    cod_amount_paise: Math.max(0, Math.round(Number(payment.cod_amount_paise) || 0)),
    advance_refund_status: "not_required",
    cod_status: paymentMode === "cod_advance" ? "none" : "none",
    cod_remitted_at: null,
    idempotency_key: payment.idempotency_key || null,
    tracking_number: null,
    courier: null,
    awb: null,
    tracking_url: null,
    label_url: null,
    shipping_charge: Math.max(0, shippingCharge),
    weight_grams: Number(totals.weightGrams) || null,
    shiprocket_order_id: null,
    shiprocket_shipment_id: null,
  };

  if (!row.customer_name || !row.phone || !row.email) {
    throw Object.assign(new Error("customer name, phone and email are required"), { status: 400 });
  }

  const items = (totals.items || []).map((i) => ({
    product_id: i.productId,
    name_snapshot: i.name,
    price_paise_snapshot: i.price_paise,
    purchase_cost_snapshot_paise: i.purchase_cost_paise == null ? null : Math.max(0, Math.round(Number(i.purchase_cost_paise))),
    financial_snapshot_at: new Date().toISOString(),
    quantity: i.qty,
  }));

  if (hasSupabase()) {
    const sb = getServiceClient();
    let payload = row;
    let inserted = await sb.from("orders").insert(payload).select("*").single();
    for (let attempt = 0; attempt < 16 && inserted.error && isLegacyWriteError(inserted.error); attempt += 1) {
      const missing = String(inserted.error.message || "").match(/'([a-z0-9_]+)' column/i);
      payload = { ...payload };
      if (missing) delete payload[missing[1]];
      if (row.payment_mode === "cod_advance") {
        payload.payment_status = legacyPaymentStatus(row.payment_status);
        payload.payment_method = "cod_advance";
        payload.address = { ...(payload.address || {}), cod: codSnapshot(row) };
      }
      inserted = await sb.from("orders").insert(payload).select("*").single();
    }
    if (inserted.error) throw Object.assign(new Error(inserted.error.message), { status: 500 });
    const order = hydrateOrder(inserted.data);

    const { error: itemErr } = await sb.from("order_items").insert(
      items.map((i) => ({ ...i, order_id: order.id })),
    );
    if (itemErr) throw Object.assign(new Error(itemErr.message), { status: 500 });

    return { ...order, order_number: orderNumber };
  }

  const local = readLocal();
  const order = {
    id: randomUUID(),
    ...row,
    order_number: orderNumber,
    items,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  local.unshift(order);
  writeLocal(local);
  return order;
}

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

function orderNumberMatches(o, num) {
  const stored = publicOrderNumber(o);
  const fromAddress = o.address?.order_number ? String(o.address.order_number).toUpperCase() : null;
  const id = String(o.id || "").toUpperCase();
  return (
    stored === num ||
    fromAddress === num ||
    id === num ||
    id.replace(/-/g, "").startsWith(num.replace(/^SN-/, "")) ||
    (o.awb && String(o.awb).toUpperCase() === num)
  );
}

/** Customer track — order number (or UUID / AWB) + phone. Email still accepted as fallback. */
/**
 * Orders placed with this phone number (paid ones only), newest first.
 * Returns only non-sensitive summary fields: no name, address or email.
 */
export async function listOrdersByPhone(phone) {
  const ph = normalizePhone(phone);
  if (ph.length < 10) return [];

  let rows;
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .select("*, order_items(*)")
      .ilike("phone", `%${ph.slice(-4)}`)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    rows = data || [];
  } else {
    rows = readLocal();
  }

  return rows
    .filter((o) => normalizePhone(o.phone) === ph)
    .filter((o) => !["pending", "failed"].includes(String(o.payment_status || "")))
    .slice(0, 25)
    .map((o) => ({
      orderNumber: publicOrderNumber(o),
      created_at: o.created_at,
      total_paise: o.total_paise ?? null,
      order_status: o.order_status || "new",
      items: (o.order_items || o.items || [])
        .map((i) => i.name_snapshot || i.name)
        .filter(Boolean)
        .slice(0, 3),
      shipped: Boolean(o.courier || o.tracking_number || o.awb || o.tracking_url),
    }));
}

export async function trackOrder({ orderNumber, phone, email }) {
  const num = String(orderNumber || "").trim().toUpperCase();
  const ph = normalizePhone(phone);
  const em = String(email || "").trim().toLowerCase();
  if (!num || (!ph && !em)) return null;

  const match = (o) => {
    if (!orderNumberMatches(o, num)) return false;
    if (ph) return normalizePhone(o.phone) === ph;
    return String(o.email || "").toLowerCase() === em;
  };

  if (hasSupabase()) {
    const sb = getServiceClient();
    let query = sb.from("orders").select("*, order_items(*)").order("created_at", { ascending: false }).limit(80);
    if (em) query = query.ilike("email", em);
    const { data, error } = await query;
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    const found = (data || []).find(match) ?? null;
    if (!found) return null;
    return hydrateOrder({ ...found, order_number: publicOrderNumber(found) });
  }

  const found = readLocal().find(match) ?? null;
  if (!found) return null;
  return hydrateOrder({ ...found, order_number: publicOrderNumber(found) });
}

export async function findOrderByAwb(awb) {
  const code = String(awb || "").trim();
  if (!code) return null;
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .select("*, order_items(*)")
      .eq("awb", code)
      .maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return hydrateOrder(data);
  }
  return hydrateOrder(readLocal().find((o) => o.awb === code) ?? null);
}

export async function findOrderByShiprocketId(srOrderId) {
  const id = String(srOrderId || "").trim();
  if (!id) return null;
  if (hasSupabase()) {
    const sb = getServiceClient();
    const bySr = await sb
      .from("orders")
      .select("*, order_items(*)")
      .eq("shiprocket_order_id", id)
      .maybeSingle();
    if (bySr.error) throw Object.assign(new Error(bySr.error.message), { status: 500 });
    if (bySr.data) return bySr.data;
    const byId = await sb.from("orders").select("*, order_items(*)").eq("id", id).maybeSingle();
    if (byId.error) throw Object.assign(new Error(byId.error.message), { status: 500 });
    return byId.data;
  }
  return (
    readLocal().find((o) => String(o.shiprocket_order_id) === id || String(o.id) === id) ?? null
  );
}

const SHIPPING_FIELDS = [
  "awb",
  "courier",
  "tracking_url",
  "label_url",
  "tracking_number",
  "shiprocket_order_id",
  "shiprocket_shipment_id",
  "order_status",
  "weight_grams",
  "shipping_charge",
];

/** Partial carrier progress (ids before AWB, then AWB/label). Does not invent status. */
export async function saveShippingProgress(orderId, patch) {
  const updates = {};
  for (const key of SHIPPING_FIELDS) {
    if (patch[key] !== undefined && patch[key] !== null) updates[key] = patch[key];
  }
  if (Object.keys(updates).length === 0) return getOrder(orderId);

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .update(updates)
      .eq("id", orderId)
      .select("*, order_items(*)")
      .single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return data;
  }

  const local = readLocal();
  const idx = local.findIndex((o) => o.id === orderId);
  if (idx === -1) throw Object.assign(new Error("Order not found"), { status: 404 });
  local[idx] = { ...local[idx], ...updates, updated_at: new Date().toISOString() };
  writeLocal(local);
  return local[idx];
}

/** Orders with an AWB that are not yet delivered / RTO / cancelled. */
export async function listOpenShipments() {
  const open = ["shipped", "in_transit", "out_for_delivery"];
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .select("id, awb, order_status, tracking_url")
      .not("awb", "is", null)
      .in("order_status", open);
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return data || [];
  }
  return readLocal().filter((o) => o.awb && open.includes(o.order_status));
}

/** Persist carrier shipment fields and mark shipped. */
export async function applyShipment(orderId, shipment) {
  const updates = {
    awb: shipment.awb,
    courier: shipment.courier,
    tracking_url: shipment.tracking_url,
    label_url: shipment.label_url,
    tracking_number: shipment.awb,
    shiprocket_order_id: shipment.shiprocket_order_id,
    shiprocket_shipment_id: shipment.shiprocket_shipment_id,
    order_status: "shipped",
  };
  if (shipment.weight_grams != null) updates.weight_grams = shipment.weight_grams;
  if (shipment.shipping_charge != null) updates.shipping_charge = shipment.shipping_charge;

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .update(updates)
      .eq("id", orderId)
      .select("*, order_items(*)")
      .single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return data;
  }

  const local = readLocal();
  const idx = local.findIndex((o) => o.id === orderId);
  if (idx === -1) throw Object.assign(new Error("Order not found"), { status: 404 });
  local[idx] = { ...local[idx], ...updates, updated_at: new Date().toISOString() };
  writeLocal(local);
  return local[idx];
}

/** Idempotent webhook status update. */
export async function applyShippingStatus(order, nextStatus) {
  if (!order || !nextStatus) return { order, changed: false };
  if (order.order_status === nextStatus) return { order, changed: false };

  // Don't regress delivered/cancelled/rto except allowing rto after shipped
  const rank = {
    new: 0,
    packed: 1,
    shipped: 2,
    in_transit: 3,
    out_for_delivery: 4,
    delivered: 5,
    rto: 5,
    cancelled: 5,
  };
  const cur = rank[order.order_status] ?? 0;
  const next = rank[nextStatus] ?? 0;
  if (next < cur && order.order_status !== "rto") {
    return { order, changed: false };
  }

  const updated = await updateOrderAdmin(order.id, { order_status: nextStatus });
  return { order: updated, changed: true };
}

export async function attachRazorpayOrderId(orderId, razorpayOrderId) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .update({ razorpay_order_id: razorpayOrderId })
      .eq("id", orderId)
      .select("*")
      .single();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return data;
  }
  const local = readLocal();
  const idx = local.findIndex((o) => o.id === orderId);
  if (idx === -1) return null;
  local[idx] = { ...local[idx], razorpay_order_id: razorpayOrderId, updated_at: new Date().toISOString() };
  writeLocal(local);
  return local[idx];
}

export async function findByIdempotencyKey(key) {
  const idem = String(key || "").trim();
  if (!idem) return null;
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .select("*, order_items(*)")
      .eq("idempotency_key", idem)
      .maybeSingle();
    if (error) {
      if (isMissingColumnError(error)) return null;
      throw Object.assign(new Error(error.message), { status: 500 });
    }
    return data;
  }
  return readLocal().find((o) => o.idempotency_key === idem) ?? null;
}

export async function findByRazorpayOrderId(razorpayOrderId) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .select("*, order_items(*)")
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return hydrateOrder(data);
  }
  return hydrateOrder(readLocal().find((o) => o.razorpay_order_id === razorpayOrderId) ?? null);
}

const ADVANCE_SETTLED = new Set(["advance_paid", "cod_collected_pending_remittance", "cod_remitted"]);

async function reduceOnce(items, orderId = null) {
  await reduceStock(
    (items || []).map((i) => ({
      productId: i.product_id || i.productId,
      qty: i.quantity || i.qty,
    })), orderId,
  );
}

/** Idempotent advance capture. Stock drops once, same as a prepaid payment. */
async function markAdvancePaid(order, razorpayPaymentId) {
  if (ADVANCE_SETTLED.has(order.payment_status)) {
    return { order, alreadyPaid: true, missing: false };
  }
  const items = order.order_items || order.items || [];
  const patch = {
    payment_status: "advance_paid",
    razorpay_payment_id: razorpayPaymentId,
    order_status: "pending",
    cod_status: "to_collect",
  };

  if (hasSupabase()) {
    const sb = getServiceClient();
    let { data, error } = await sb
      .from("orders")
      .update(patch)
      .eq("id", order.id)
      .eq("payment_status", "advance_pending")
      .select("*")
      .maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    if (!data) {
      const retry = await sb
        .from("orders")
        .update(patch)
        .eq("id", order.id)
        .eq("payment_status", "expired")
        .select("*")
        .maybeSingle();
      if (retry.error) throw Object.assign(new Error(retry.error.message), { status: 500 });
      data = retry.data;
    }
    if (!data && order.address?.cod) {
      const legacy = await sb
        .from("orders")
        .update({
          payment_status: "paid",
          razorpay_payment_id: razorpayPaymentId,
          order_status: "pending",
          address: {
            ...(order.address || {}),
            cod: {
              ...(order.address.cod || {}),
              payment_mode: "cod_advance",
              payment_status: "advance_paid",
              advance_paise: order.advance_paise || 0,
              balance_due_paise: order.balance_due_paise || 0,
              cod_amount_paise: order.cod_amount_paise || 0,
              cod_status: "to_collect",
              advance_refund_status: order.advance_refund_status || "not_required",
            },
          },
        })
        .eq("id", order.id)
        .eq("payment_status", "pending")
        .select("*")
        .maybeSingle();
      if (legacy.error) throw Object.assign(new Error(legacy.error.message), { status: 500 });
      data = legacy.data;
    }
    if (!data) {
      const again = await findByRazorpayOrderId(order.razorpay_order_id);
      if (again && ADVANCE_SETTLED.has(again.payment_status)) {
        return { order: again, alreadyPaid: true, missing: false };
      }
      throw Object.assign(new Error("This advance payment is no longer open"), { status: 409 });
    }
  await reduceOnce(items, order.id);
    return { order: hydrateOrder(data), alreadyPaid: false, missing: false };
  }

  const local = readLocal();
  const idx = local.findIndex((o) => o.id === order.id);
  if (idx === -1) return { order: null, alreadyPaid: false, missing: true };
  if (ADVANCE_SETTLED.has(local[idx].payment_status)) {
    return { order: local[idx], alreadyPaid: true, missing: false };
  }
  if (!["advance_pending", "expired"].includes(local[idx].payment_status)) {
    throw Object.assign(new Error("This advance payment is no longer open"), { status: 409 });
  }
  local[idx] = { ...local[idx], ...patch, updated_at: new Date().toISOString() };
  writeLocal(local);
  await reduceOnce(local[idx].items || [], local[idx].id);
  return { order: local[idx], alreadyPaid: false, missing: false };
}

/**
 * Idempotent capture. COD orders become advance_paid; prepaid orders become paid.
 * amountPaise, when present, must match the amount this server created at Razorpay.
 */
export async function markOrderPaidIdempotent({ razorpayOrderId, razorpayPaymentId, amountPaise }) {
  const order = await findByRazorpayOrderId(razorpayOrderId);
  if (!order) {
    return { order: null, alreadyPaid: false, missing: true };
  }
  if (amountPaise != null && Number.isFinite(Number(amountPaise))) {
    const expected = order.payment_mode === "cod_advance" ? Number(order.advance_paise) : Number(order.total_paise);
    if (Number(amountPaise) !== expected) {
      throw Object.assign(new Error("Paid amount does not match this order"), { status: 400 });
    }
  }
  if (order.payment_mode === "cod_advance") {
    return markAdvancePaid(order, razorpayPaymentId);
  }
  if (order.payment_status === "paid") {
    return { order, alreadyPaid: true, missing: false };
  }

  const items = order.order_items || order.items || [];

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .update({
        payment_status: "paid",
        razorpay_payment_id: razorpayPaymentId,
      })
      .eq("id", order.id)
      .eq("payment_status", "pending")
      .select("*")
      .maybeSingle();

    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    if (!data) {
      const again = await findByRazorpayOrderId(razorpayOrderId);
      return { order: again, alreadyPaid: true, missing: false };
    }

    await reduceOnce(items, order.id);
    return { order: data, alreadyPaid: false, missing: false };
  }

  const local = readLocal();
  const idx = local.findIndex((o) => o.id === order.id);
  if (idx === -1) return { order: null, alreadyPaid: false, missing: true };
  if (local[idx].payment_status === "paid") {
    return { order: local[idx], alreadyPaid: true, missing: false };
  }
  local[idx] = {
    ...local[idx],
    payment_status: "paid",
    razorpay_payment_id: razorpayPaymentId,
    updated_at: new Date().toISOString(),
  };
  writeLocal(local);
  await reduceOnce(local[idx].items || [], local[idx].id);
  return { order: local[idx], alreadyPaid: false, missing: false };
}

/** Abandoned COD advances expire after 30 minutes. Stock was not reserved, matching prepaid. */
export async function expireAdvanceOrders(now = Date.now()) {
  const cutoff = new Date(now - 30 * 60 * 1000).toISOString();
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("orders")
      .update({ payment_status: "expired", order_status: "cancelled" })
      .eq("payment_mode", "cod_advance")
      .eq("payment_status", "advance_pending")
      .lt("created_at", cutoff)
      .select("id");
    if (error) {
      if (!isMissingColumnError(error)) console.error("[cod] expire", error.message);
      return 0;
    }
    return data?.length || 0;
  }
  const local = readLocal();
  let count = 0;
  for (const row of local) {
    if (
      row.payment_mode === "cod_advance" &&
      row.payment_status === "advance_pending" &&
      row.created_at < cutoff
    ) {
      row.payment_status = "expired";
      row.order_status = "cancelled";
      row.updated_at = new Date().toISOString();
      count += 1;
    }
  }
  if (count) writeLocal(local);
  return count;
}

/**
 * Apply a courier status. Delivered COD moves to remittance pending.
 * RTO keeps the advance and sets the refund flag from the policy.
 */
export async function applyCarrierOutcome(order, nextStatus, { refundOnRto = false } = {}) {
  const statusResult = await applyShippingStatus(order, nextStatus);
  let current = statusResult.order;
  if (!current || current.payment_mode !== "cod_advance") return statusResult;

  if (nextStatus === "delivered" && current.payment_status === "advance_paid") {
    current = await updateOrderAdmin(current.id, {
      payment_status: "cod_collected_pending_remittance",
      cod_status: "remittance_pending",
    });
    return { order: current, changed: true };
  }

  if (nextStatus === "rto" && current.advance_refund_status !== "refunded") {
    current = await updateOrderAdmin(current.id, {
      cod_status: "rto",
      advance_refund_status: refundOnRto ? "refundable" : "non_refundable",
    });
    return { order: current, changed: true };
  }

  return { order: current, changed: statusResult.changed };
}

export async function markOrderFailed(razorpayOrderId) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    await sb
      .from("orders")
      .update({ payment_status: "failed" })
      .eq("razorpay_order_id", razorpayOrderId)
      .eq("payment_status", "pending");
    return;
  }
  const local = readLocal();
  const idx = local.findIndex((o) => o.razorpay_order_id === razorpayOrderId);
  if (idx === -1) return;
  if (local[idx].payment_status === "pending") {
    local[idx].payment_status = "failed";
    local[idx].updated_at = new Date().toISOString();
    writeLocal(local);
  }
}

export async function listOrders({ status, paymentStatus, q, from, to } = {}) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    let query = sb.from("orders").select("*, order_items(*)").order("created_at", { ascending: false });
    if (status) query = query.eq("order_status", status);
    if (paymentStatus) query = query.eq("payment_status", paymentStatus);
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lte("created_at", to);
    const { data, error } = await query;
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    let rows = data || [];
    if (q) {
      const s = String(q).toLowerCase();
      rows = rows.filter(
        (o) =>
          o.id.toLowerCase().includes(s) ||
          o.customer_name?.toLowerCase().includes(s) ||
          o.phone?.includes(s) ||
          o.email?.toLowerCase().includes(s) ||
          o.razorpay_order_id?.toLowerCase().includes(s) ||
          o.awb?.toLowerCase().includes(s) ||
          o.tracking_number?.toLowerCase().includes(s) ||
          o.courier?.toLowerCase().includes(s),
      );
    }
    return rows.map(hydrateOrder);
  }

  let rows = readLocal();
  if (status) rows = rows.filter((o) => o.order_status === status);
  if (paymentStatus) rows = rows.filter((o) => o.payment_status === paymentStatus);
  if (from) rows = rows.filter((o) => o.created_at >= from);
  if (to) rows = rows.filter((o) => o.created_at <= to);
  if (q) {
    const s = String(q).toLowerCase();
    rows = rows.filter(
      (o) =>
        o.id.toLowerCase().includes(s) ||
        o.customer_name?.toLowerCase().includes(s) ||
        o.phone?.includes(s) ||
        o.email?.toLowerCase().includes(s) ||
        o.razorpay_order_id?.toLowerCase().includes(s) ||
        o.awb?.toLowerCase().includes(s) ||
        o.tracking_number?.toLowerCase().includes(s) ||
        o.courier?.toLowerCase().includes(s),
    );
  }
  return rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(hydrateOrder);
}

/** Server-side order listing for admin tables. The legacy listOrders contract remains unchanged. */
export async function listOrdersPage({ status, workflow, paymentStatus, paymentGroup, paymentMode, shipmentStatus, courier, q, from, to, sort = "created_at", direction = "desc", page = 1, pageSize = 25 } = {}) {
  const currentPage = Math.max(1, Number(page) || 1);
  const size = Math.min(100, Math.max(1, Number(pageSize) || 25));
  const allowedSort = new Set(["created_at", "total_paise", "order_status", "payment_status", "customer_name"]);
  const sortColumn = allowedSort.has(String(sort)) ? String(sort) : "created_at";
  const ascending = String(direction).toLowerCase() === "asc";
  if (hasSupabase()) {
    const sb = getServiceClient();
    let query = sb.from("orders").select("*, order_items(*)", { count: "exact" }).order(sortColumn, { ascending });
    if (status) query = query.eq("order_status", String(status));
    if (workflow === "pending") query = query.in("order_status", ["new", "pending"]);
    if (workflow === "waiting_to_be_packed") query = query.eq("order_status", "waiting_to_be_packed");
    if (workflow === "waiting_to_be_picked") query = query.in("order_status", ["packed", "waiting_to_be_picked", "picked"]);
    if (workflow === "shipped") query = query.in("order_status", ["shipped", "in_transit", "out_for_delivery"]);
    if (workflow === "delivered") query = query.eq("order_status", "delivered");
    if (workflow === "exceptions") query = query.in("order_status", ["rto", "cancelled"]);
    if (paymentStatus) query = query.eq("payment_status", String(paymentStatus));
    // Shipping-stage tabs are authoritative for orders that already have a
    // workflow state. Older orders may keep payment metadata in the address
    // snapshot, so filtering by the top-level payment_status hides them.
    if (paymentGroup === "paid" && (!workflow || workflow === "pending")) query = query.in("payment_status", ["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"]);
    if (paymentGroup === "prospects") query = query.in("payment_status", ["pending", "advance_pending", "failed", "expired"]);
    if (paymentMode) query = query.eq("payment_mode", String(paymentMode));
    if (shipmentStatus) query = query.eq("order_status", String(shipmentStatus));
    if (courier) query = query.ilike("courier", `%${String(courier).replace(/[%_,]/g, "")}%%`);
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lte("created_at", to);
    if (q) {
      const safe = String(q).replace(/[^a-zA-Z0-9 @._+-]/g, "").slice(0, 80);
      if (safe) query = query.or(`id.ilike.%${safe}%,customer_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%,awb.ilike.%${safe}%,tracking_number.ilike.%${safe}%,courier.ilike.%${safe}%`);
    }
    const { data, error, count } = await query.range((currentPage - 1) * size, currentPage * size - 1);
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return { orders: (data || []).map(hydrateOrder), total: count || 0, page: currentPage, page_size: size };
  }
  const rows = await listOrders({ status, paymentStatus, q, from, to });
  const filtered = rows.filter((row) => (!paymentMode || row.payment_mode === paymentMode) && (!shipmentStatus || row.order_status === shipmentStatus) && (!courier || String(row.courier || "").toLowerCase().includes(String(courier).toLowerCase())));
  filtered.sort((a, b) => { const left = String(a[sortColumn] ?? ""); const right = String(b[sortColumn] ?? ""); const result = left.localeCompare(right, undefined, { numeric: true }); return ascending ? result : -result; });
  return { orders: filtered.slice((currentPage - 1) * size, currentPage * size), total: filtered.length, page: currentPage, page_size: size };
}

export async function getOrder(id) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("orders").select("*, order_items(*, products(weight_grams,length,breadth,height))").eq("id", id).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return hydrateOrder(data);
  }
  return hydrateOrder(readLocal().find((o) => o.id === id) ?? null);
}

export async function updateOrderAdmin(id, patch) {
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
  const updates = {};
  for (const k of allowed) {
    if (patch[k] !== undefined) updates[k] = patch[k];
  }
  for (const k of ["courier", "tracking_number", "tracking_url"]) {
    if (updates[k] !== undefined) {
      const v = String(updates[k] ?? "").trim().slice(0, k === "tracking_url" ? 500 : 120);
      updates[k] = v || null;
    }
  }
  if (updates.tracking_url && !/^https?:\/\/\S+$/i.test(updates.tracking_url)) {
    throw Object.assign(new Error("Tracking link must start with http:// or https://"), { status: 400 });
  }
  if (updates.order_status) {
    const ok = [
      "new",
      "pending",
      "waiting_to_be_packed",
      "packed",
      "waiting_to_be_picked",
      "picked",
      "shipped",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "rto",
      "cancelled",
    ];
    if (!ok.includes(updates.order_status)) {
      throw Object.assign(new Error("Invalid order_status"), { status: 400 });
    }
  }
  if (updates.payment_status) {
    const ok = [
      "pending",
      "paid",
      "failed",
      "advance_pending",
      "advance_paid",
      "cod_collected_pending_remittance",
      "cod_remitted",
      "expired",
    ];
    if (!ok.includes(updates.payment_status)) {
      throw Object.assign(new Error("Invalid payment_status"), { status: 400 });
    }
  }
  if (
    updates.advance_refund_status &&
    !["not_required", "refundable", "non_refundable", "refunded"].includes(updates.advance_refund_status)
  ) {
    throw Object.assign(new Error("Invalid advance_refund_status"), { status: 400 });
  }
  if (updates.cod_status && !["none", "to_collect", "remittance_pending", "remitted", "rto"].includes(updates.cod_status)) {
    throw Object.assign(new Error("Invalid cod_status"), { status: 400 });
  }

  if (updates.order_status === "cancelled" && updates.advance_refund_status === undefined) {
    const existing = await getOrder(id);
    if (
      existing?.payment_mode === "cod_advance" &&
      existing.payment_status === "advance_paid" &&
      !existing.awb &&
      existing.advance_refund_status !== "refunded"
    ) {
      const settings = await getSettings();
      if (settings.cod_refund_before_ship) updates.advance_refund_status = "refundable";
    }
  }

  if (hasSupabase()) {
    const sb = getServiceClient();
    let { data, error } = await sb.from("orders").update(updates).eq("id", id).select("*, order_items(*)").single();
    if (error && isLegacyWriteError(error)) {
      const existing = await sb.from("orders").select("address").eq("id", id).maybeSingle();
      const address = existing.data?.address || {};
      const cod = { ...(address.cod || {}), ...codSnapshot({ ...address.cod, ...updates, payment_status: updates.payment_status || address.cod?.payment_status }) };
      const safe = withoutCodColumns(updates);
      if (updates.payment_status) safe.payment_status = legacyPaymentStatus(updates.payment_status);
      safe.address = { ...address, cod };
      const retry = await sb.from("orders").update(safe).eq("id", id).select("*, order_items(*)").single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return hydrateOrder(data);
  }

  const local = readLocal();
  const idx = local.findIndex((o) => o.id === id);
  if (idx === -1) throw Object.assign(new Error("Order not found"), { status: 404 });
  local[idx] = { ...local[idx], ...updates, updated_at: new Date().toISOString() };
  writeLocal(local);
  return local[idx];
}

export async function dashboardStats() {
  const orders = await listOrders();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const isToday = (order) => {
    const value = String(order.created_at || "");
    return Boolean(value) && !Number.isNaN(Date.parse(value)) && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(value)) === today;
  };
  const paid = orders.filter((o) => o.payment_status === "paid");
  const pending = orders.filter((o) => o.payment_status === "pending" || o.payment_status === "advance_pending");
  const revenue = paid.reduce((s, o) => s + (Number(o.total_paise) || 0), 0);
  const advanceRevenue = orders
    .filter((o) =>
      ["advance_paid", "cod_collected_pending_remittance", "cod_remitted"].includes(o.payment_status),
    )
    .reduce((s, o) => s + (Number(o.advance_paise) || 0), 0);
  const codToCollect = orders.filter(
    (o) =>
      o.payment_mode === "cod_advance" &&
      o.payment_status === "advance_paid" &&
      !["delivered", "rto", "cancelled"].includes(o.order_status),
  );
  const codRemittance = orders.filter((o) => o.payment_status === "cod_collected_pending_remittance");
  return {
    todayOrders: orders.filter(isToday).length,
    todayRevenuePaise: orders.filter((o) => isToday(o) && o.payment_status === "paid").reduce((s, o) => s + (Number(o.total_paise) || 0), 0),
    totalOrders: orders.length,
    paidOrders: paid.length,
    pendingOrders: pending.length,
    totalRevenuePaise: revenue + advanceRevenue,
    codToCollectPaise: codToCollect.reduce((s, o) => s + (Number(o.balance_due_paise) || 0), 0),
    codToCollectCount: codToCollect.length,
    codRemittancePendingPaise: codRemittance.reduce((s, o) => s + (Number(o.balance_due_paise) || 0), 0),
    codRemittancePendingCount: codRemittance.length,
    ordersToPack: paid.filter((o) => o.order_status === "waiting_to_be_packed").length,
    awaitingPickup: paid.filter((o) => ["packed", "waiting_to_be_picked", "picked"].includes(o.order_status)).length,
    inTransit: paid.filter((o) => ["shipped", "in_transit", "out_for_delivery"].includes(o.order_status)).length,
    deliveredOrders: paid.filter((o) => o.order_status === "delivered").length,
    cancelledOrders: orders.filter((o) => o.order_status === "cancelled").length,
    exceptionOrders: orders.filter((o) => ["rto", "cancelled"].includes(o.order_status)).length,
    prepaidOrders: paid.filter((o) => o.payment_mode !== "cod_advance").length,
    codOrders: orders.filter((o) => o.payment_mode === "cod_advance").length,
    averageOrderValuePaise: paid.length ? Math.round(revenue / paid.length) : 0,
  };
}
