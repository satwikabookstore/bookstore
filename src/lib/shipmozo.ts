type Env = Record<string, string>;
type Row = Record<string, unknown>;

export type ShipmozoOrder = Row & {
  id?: string; order_number?: string; customer_name?: string; phone?: string; email?: string;
  address?: Row | null; total_paise?: number; payment_mode?: string; cod_amount_paise?: number;
  weight_grams?: number; order_items?: Row[]; shipmozo_order_id?: string | null; awb?: string | null;
};

function config(env: unknown) {
  const source = (env && typeof env === "object" ? env : {}) as Env;
  const base = (source.SHIPMOZO_BASE_URL || "https://shipping-api.com/app/api/v1").replace(/\/$/, "");
  const publicKey = source.SHIPMOZO_PUBLIC_KEY || "";
  const privateKey = source.SHIPMOZO_PRIVATE_KEY || "";
  const warehouseId = source.SHIPMOZO_WAREHOUSE_ID || "";
  const pickupPincode = source.SHIPMOZO_PICKUP_PINCODE || "";
  return publicKey && privateKey ? { base, publicKey, privateKey, warehouseId, pickupPincode } : null;
}

async function request(env: unknown, path: string, init: RequestInit = {}) {
  const settings = config(env);
  if (!settings) throw new Error("Shipmozo is not configured");
  const headers = new Headers(init.headers);
  headers.set("public-key", settings.publicKey);
  headers.set("private-key", settings.privateKey);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  try {
    response = await fetch(`${settings.base}${path}`, { ...init, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
  const text = await response.text();
  let data: Row = {};
  try { data = text ? (JSON.parse(text) as Row) : {}; } catch { data = { message: text }; }
  if (!response.ok || String(data.result) === "0") {
    const nested = data.data && typeof data.data === "object" ? data.data as Row : {};
    const message = String(data.error || nested.error || data.message || nested.message || `Shipmozo request failed (${response.status})`);
    throw new Error(message === "Error" ? `Shipmozo rejected ${path} (${response.status})` : message);
  }
  return data;
}

function digits(value: unknown) { return String(value ?? "").replace(/\D/g, ""); }
function pin(value: unknown) { return Number(digits(value).slice(0, 6)); }
function phone(value: unknown) { return Number(digits(value).slice(-10)); }
function addressOf(order: ShipmozoOrder) { return order.address && typeof order.address === "object" ? order.address : {}; }
function publicOrderId(order: ShipmozoOrder) {
  const address = addressOf(order);
  return String(order.order_number || address.order_number || `SN-${String(order.id || "").replace(/-/g, "").slice(0, 6)}`).toUpperCase();
}
function products(order: ShipmozoOrder) {
  return (order.order_items || []).map((item) => ({
    name: String(item.name_snapshot || "Book"), sku_number: String(item.product_id || "BOOK"),
    quantity: Math.max(1, Number(item.quantity) || 1), discount: "", hsn: "4901",
    unit_price: Math.max(0, Math.round(Number(item.price_paise_snapshot || 0) / 100)), product_category: "Books",
  }));
}
function pushPayload(order: ShipmozoOrder, warehouseId: string) {
  const address = addressOf(order);
  const isCod = order.payment_mode === "cod_advance";
  const dimensions = shipmentDimensions(order);
  return {
    order_id: publicOrderId(order), order_date: new Date().toISOString().slice(0, 10), order_type: "ESSENTIALS",
    consignee_name: String(order.customer_name || "").trim(), consignee_phone: phone(order.phone), consignee_email: String(order.email || "").trim(),
    consignee_address_line_one: String(address.line1 || address.address || "").trim(), consignee_address_line_two: String(address.line2 || "").trim(),
    consignee_pin_code: pin(address.postal || address.pincode), consignee_city: String(address.city || "").trim(), consignee_state: String(address.state || "").trim(),
    product_detail: products(order), payment_type: isCod ? "COD" : "PREPAID",
    cod_amount: isCod ? String(Math.max(0, Math.round(Number(order.cod_amount_paise || order.total_paise || 0) / 100))) : "",
    weight: dimensions.weight_grams, length: dimensions.length, width: dimensions.width, height: dimensions.height,
    warehouse_id: warehouseId, gst_ewaybill_number: "", gstin_number: "",
  };
}
function optionsFrom(value: unknown): Row[] {
  if (Array.isArray(value)) return value.filter((item): item is Row => Boolean(item && typeof item === "object"));
  if (!value || typeof value !== "object") return [];
  const row = value as Row;
  for (const key of ["couriers", "courier_list", "rates", "rate_list", "data"]) {
    const options = optionsFrom(row[key]);
    if (options.length) return options;
  }
  return [];
}
function courierId(option: Row) { return Number(option.courier_id ?? option.courier_company_id ?? option.id ?? 0); }
function numeric(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = numeric(item);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  if (value && typeof value === "object") {
    const row = value as Row;
    for (const key of ["amount", "total", "value", "charge", "price", "freight", "freight_charge", "shipping_charge", "total_charge", "total_charges", "chargeable_amount", "final_amount", "grand_total"]) {
      const parsed = numeric(row[key]);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return Number.NaN;
}
function courierCost(option: Row) {
  for (const key of ["total_amount", "total", "rate", "freight_charge", "shipping_charge", "amount", "cost", "freight", "shipping_cost", "courier_charge", "total_charge", "total_charges", "chargeable_amount", "final_amount", "grand_total", "charges", "pricing", "rate_card", "charge_details"]) {
    const value = numeric(option[key]);
    if (Number.isFinite(value)) return value;
  }
  return Number.POSITIVE_INFINITY;
}

// Shipmozo's rate calculator validates order_id as a numeric merchant
// reference. The storefront order number (for example SN-1907D6) is a
// display identifier and is valid for push-order, but not for this endpoint.
function shipmentDimensions(order: ShipmozoOrder) {
  const items = order.order_items || [];
  let weight = 0; let length = 0; let width = 0; let height = 0;
  for (const item of items) {
    const product = (item.products || item.product || {}) as Row;
    const quantity = Math.max(1, Number(item.quantity ?? item.qty) || 1);
    weight += Math.max(1, Number(item.weight_grams ?? product.weight_grams) || 200) * quantity;
    length = Math.max(length, Number(item.length ?? product.length) || 10);
    width = Math.max(width, Number(item.breadth ?? item.width ?? product.breadth) || 10);
    height += Math.max(0.1, Number(item.height ?? product.height) || 5) * quantity;
  }
  return { weight_grams: Math.max(50, Math.round(weight || Number(order.weight_grams) || 200)), length: Math.max(1, Math.ceil(length || 10)), width: Math.max(1, Math.ceil(width || 10)), height: Math.max(1, Math.ceil(height || 5)) };
}

function ratePayload(order: ShipmozoOrder, id: string, pickupPincode: string) {
  const address = addressOf(order); const dimensions = shipmentDimensions(order);
  return { order_id: id, pickup_pincode: pin(pickupPincode), delivery_pincode: pin(address.postal || address.pincode), payment_type: order.payment_mode === "cod_advance" ? "COD" : "PREPAID", shipment_type: "FORWARD", order_amount: Math.round(Number(order.total_paise || 0) / 100), type_of_package: "SPS", rov_type: "ROV_OWNER", cod_amount: order.payment_mode === "cod_advance" ? String(Math.round(Number(order.cod_amount_paise || 0) / 100)) : "", weight: dimensions.weight_grams, dimensions: [{ no_of_box: "1", length: String(dimensions.length), width: String(dimensions.width), height: String(dimensions.height) }] };
}

export async function quoteShipment(env: unknown, order: ShipmozoOrder) {
  const settings = config(env); if (!settings?.pickupPincode) throw new Error("SHIPMOZO_PICKUP_PINCODE is not configured");
  if (!settings.warehouseId) throw new Error("SHIPMOZO_WAREHOUSE_ID is not configured");
  const delivery = pin(addressOf(order).postal || addressOf(order).pincode); if (!delivery) throw new Error("Delivery pincode is missing or invalid");
  const dimensions = shipmentDimensions(order);
  let shipmozoOrderId = String(order.shipmozo_order_id || "");
  if (!shipmozoOrderId) {
    const pushed = await request(env, "/push-order", { method: "POST", body: JSON.stringify(pushPayload(order, settings.warehouseId)) });
    shipmozoOrderId = String(((pushed.data || {}) as Row).order_id || "");
  }
  if (!shipmozoOrderId) throw new Error("Shipmozo did not return a draft order id");
  const rate = await request(env, "/rate-calculator", { method: "POST", body: JSON.stringify(ratePayload(order, shipmozoOrderId, settings.pickupPincode)) });
  const couriers = optionsFrom(rate.data).filter((option) => courierId(option) > 0 && option.available !== false && option.serviceable !== false).map((option) => ({ ...option, courier_id: courierId(option), courier_name: String(option.courier_company || option.courier_company_service || option.courier || option.name || `Courier ${courierId(option)}`), cost: courierCost(option), available: true })).sort((a, b) => a.cost - b.cost);
  return { pickup_pincode: settings.pickupPincode, delivery_pincode: String(delivery), dimensions, couriers, shipmozo_order_id: shipmozoOrderId };
}

/** Push an accepted order, choose the cheapest available courier, and assign it. */
export async function acceptShipment(env: unknown, order: ShipmozoOrder, preferredCourierId?: number) {
  const settings = config(env);
  if (!settings?.warehouseId) throw new Error("SHIPMOZO_WAREHOUSE_ID is not configured");
  if (!settings.pickupPincode) throw new Error("SHIPMOZO_PICKUP_PINCODE is not configured");
  let pushedData: Row = {};
  let shipmozoOrderId = String(order.shipmozo_order_id || "");
  if (!shipmozoOrderId) {
    const pushed = await request(env, "/push-order", { method: "POST", body: JSON.stringify(pushPayload(order, settings.warehouseId)) });
    pushedData = (pushed.data || {}) as Row;
    shipmozoOrderId = String(pushedData.order_id || "");
  }
  if (!shipmozoOrderId) throw new Error("Shipmozo did not return an order id");
  let selected: Row | null = null;
  try {
      const rate = await request(env, "/rate-calculator", { method: "POST", body: JSON.stringify({
        ...ratePayload(order, shipmozoOrderId, settings.pickupPincode),
      }) });
      const options = optionsFrom(rate.data).filter((option) => courierId(option) > 0 && option.available !== false && option.serviceable !== false);
      const available = options.sort((a, b) => courierCost(a) - courierCost(b));
      selected = preferredCourierId == null ? available[0] || null : available.find((option) => courierId(option) === preferredCourierId) || null;
  } catch (error) { throw new Error(error instanceof Error ? `Could not calculate courier rates: ${error.message}` : "Could not calculate courier rates"); }
  if (!selected) throw new Error(preferredCourierId == null ? "No serviceable courier rate was returned for this pincode" : "Selected courier is not available for this shipment");
  const response = await request(env, "/assign-courier", { method: "POST", body: JSON.stringify({ order_id: shipmozoOrderId, courier_id: courierId(selected) }) });
  const assigned = (response.data || {}) as Row;
  return {
    shipmozo_order_id: shipmozoOrderId, shipmozo_reference_id: String(pushedData.reference_id || shipmozoOrderId),
    courier_id: courierId(selected || assigned) || null, courier_cost: selected ? courierCost(selected) : null,
    awb: String(assigned.awb_number || "") || null, tracking_number: String(assigned.awb_number || "") || null,
    courier: String(assigned.courier_company || assigned.courier_company_service || assigned.courier || selected?.courier || "") || null,
    lr_number: String(assigned.lr_number || "") || null, order_status: "waiting_to_be_packed",
  };
}

export async function scheduleShipmentPickup(env: unknown, orderId: string) {
  const response = await request(env, "/schedule-pickup", { method: "POST", body: JSON.stringify({ order_id: orderId }) });
  const data = (response.data || {}) as Row;
  return { awb: String(data.awb_number || "") || null, courier: String(data.courier || "") || null, lr_number: String(data.lr_number || "") || null };
}

export async function cancelShipment(env: unknown, orderId: string, awb: string) {
  const response = await request(env, "/cancel-order", { method: "POST", body: JSON.stringify({ order_id: orderId, awb_number: Number(awb) || awb }) });
  return (response.data || {}) as Row;
}

export async function getShipmentLabel(env: unknown, awb: string) {
  const response = await request(env, `/get-order-label/${encodeURIComponent(awb)}`);
  const data = Array.isArray(response.data) ? response.data[0] : response.data;
  return data && typeof data === "object" ? (data as Row) : {};
}

export async function trackShipment(env: unknown, awb: string) {
  const response = await request(env, `/track-order?awb_number=${encodeURIComponent(awb)}`);
  return (response.data || {}) as Row;
}

function trackingText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).toLowerCase();
  if (Array.isArray(value)) return value.map(trackingText).join(" ");
  if (typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([key, item]) => `${key} ${trackingText(item)}`).join(" ");
  return "";
}

/** Shipmozo can return lifecycle status in a field other than current_status. */
export function normalizedTrackingStatus(tracking: Row, fallback = "waiting_to_be_picked") {
  const explicit = [tracking.status, tracking.order_status, tracking.shipment_status, tracking.current_status,
    tracking.data && typeof tracking.data === "object" ? (tracking.data as Row).status : null,
    tracking.data && typeof tracking.data === "object" ? (tracking.data as Row).order_status : null]
    .map((value) => String(value || "").toLowerCase()).filter(Boolean);
  const all = trackingText(tracking);
  if (explicit.some((value) => /cancel+ed|cancel+led/.test(value)) || /\bcancel+ed|cancel+led\b/.test(all)) return "cancelled";
  if (explicit.some((value) => value.includes("delivered")) || /\bdelivered\b/.test(all)) return "delivered";
  if (explicit.some((value) => /rto|return/.test(value)) || /\brto\b|return to origin/.test(all)) return "rto";
  if (explicit.some((value) => /out for delivery|in transit|picked|shipped/.test(value)) || /out for delivery|in transit|picked|shipped/.test(all)) return "shipped";
  return fallback;
}
