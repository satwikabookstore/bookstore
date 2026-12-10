function settings() {
  const base = String(process.env.SHIPMOZO_BASE_URL || "https://shipping-api.com/app/api/v1").replace(/\/$/, "");
  const publicKey = String(process.env.SHIPMOZO_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.SHIPMOZO_PRIVATE_KEY || "").trim();
  const warehouseId = String(process.env.SHIPMOZO_WAREHOUSE_ID || "").trim();
  const pickupPincode = String(process.env.SHIPMOZO_PICKUP_PINCODE || "").trim();
  if (!publicKey || !privateKey) throw Object.assign(new Error("Shipmozo is not configured"), { status: 503 });
  if (!warehouseId) throw Object.assign(new Error("SHIPMOZO_WAREHOUSE_ID is not configured"), { status: 503 });
  return { base, publicKey, privateKey, warehouseId, pickupPincode };
}

async function request(path, init = {}) {
  const config = settings();
  if (!config.pickupPincode) throw Object.assign(new Error("SHIPMOZO_PICKUP_PINCODE is not configured"), { status: 503 });
  const headers = { Accept: "application/json", "Content-Type": "application/json", "public-key": config.publicKey, "private-key": config.privateKey, ...(init.headers || {}) };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let response;
  try {
    response = await fetch(`${config.base}${path}`, { ...init, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
  if (!response.ok || String(data.result) === "0") {
    const nested = data.data && typeof data.data === "object" ? data.data : {};
    const message = data.error || nested.error || data.message || nested.message || `Shipmozo request failed (${response.status})`;
    throw Object.assign(new Error(message === "Error" ? `Shipmozo rejected ${path} (${response.status})` : message), { status: 502 });
  }
  return data;
}

const digits = (value) => String(value ?? "").replace(/\D/g, "");
const pin = (value) => Number(digits(value).slice(0, 6));
const phone = (value) => Number(digits(value).slice(-10));
const addressOf = (order) => (order.address && typeof order.address === "object" ? order.address : {});
const publicOrderId = (order) => String(order.order_number || addressOf(order).order_number || `SN-${String(order.id || "").replace(/-/g, "").slice(0, 6)}`).toUpperCase();

function payload(order, warehouseId) {
  const address = addressOf(order);
  const cod = order.payment_mode === "cod_advance";
  const dimensions = shipmentDimensions(order);
  return {
    order_id: publicOrderId(order), order_date: new Date().toISOString().slice(0, 10), order_type: "ESSENTIALS",
    consignee_name: String(order.customer_name || "").trim(), consignee_phone: phone(order.phone), consignee_email: String(order.email || "").trim(),
    consignee_address_line_one: String(address.line1 || address.address || "").trim(), consignee_address_line_two: String(address.line2 || "").trim(),
    consignee_pin_code: pin(address.postal || address.pincode), consignee_city: String(address.city || "").trim(), consignee_state: String(address.state || "").trim(),
    product_detail: (order.order_items || []).map((item) => ({ name: String(item.name_snapshot || "Book"), sku_number: String(item.product_id || "BOOK"), quantity: Math.max(1, Number(item.quantity) || 1), discount: "", hsn: "4901", unit_price: Math.round(Number(item.price_paise_snapshot || 0) / 100), product_category: "Books" })),
    payment_type: cod ? "COD" : "PREPAID", cod_amount: cod ? String(Math.round(Number(order.cod_amount_paise || order.total_paise || 0) / 100)) : "",
    weight: dimensions.weight_grams, length: dimensions.length, width: dimensions.width, height: dimensions.height, warehouse_id: warehouseId, gst_ewaybill_number: "", gstin_number: "",
  };
}

function options(value) {
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === "object");
  if (!value || typeof value !== "object") return [];
  for (const key of ["couriers", "courier_list", "rates", "rate_list", "data"]) {
    const found = options(value[key]);
    if (found.length) return found;
  }
  return [];
}
function courierId(option) { return Number(option.courier_id || option.courier_company_id || option.id || 0); }
function numeric(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") { const parsed = Number(value.replace(/[^0-9.-]/g, "")); return Number.isFinite(parsed) ? parsed : Number.NaN; }
  if (Array.isArray(value)) for (const item of value) { const parsed = numeric(item); if (Number.isFinite(parsed)) return parsed; }
  if (value && typeof value === "object") for (const key of ["amount", "total", "value", "charge", "price", "freight", "freight_charge", "shipping_charge", "total_charge", "total_charges", "chargeable_amount", "final_amount", "grand_total"]) { const parsed = numeric(value[key]); if (Number.isFinite(parsed)) return parsed; }
  return Number.NaN;
}
function cost(option) { return ["total_amount", "total", "rate", "freight_charge", "shipping_charge", "amount", "cost", "freight", "shipping_cost", "courier_charge", "total_charge", "total_charges", "chargeable_amount", "final_amount", "grand_total", "charges", "pricing", "rate_card", "charge_details"].map((key) => numeric(option[key])).find(Number.isFinite) ?? Number.POSITIVE_INFINITY; }

function shipmentDimensions(order) {
  const items = order.order_items || order.items || [];
  let weight = 0;
  let length = 0;
  let width = 0;
  let height = 0;
  for (const item of items) {
    const product = item.products || item.product || {};
    const quantity = Math.max(1, Number(item.quantity || item.qty) || 1);
    weight += Math.max(1, Number(item.weight_grams ?? product.weight_grams) || 200) * quantity;
    length = Math.max(length, Number(item.length ?? product.length) || 10);
    width = Math.max(width, Number(item.breadth ?? item.width ?? product.breadth) || 10);
    height += Math.max(0.1, Number(item.height ?? product.height) || 5) * quantity;
  }
  return {
    weight_grams: Math.max(50, Math.round(weight || Number(order.weight_grams) || 200)),
    length: Math.max(1, Math.ceil(length || 10)),
    width: Math.max(1, Math.ceil(width || 10)),
    height: Math.max(1, Math.ceil(height || 5)),
  };
}

function ratePayload(order, shipmozoOrderId, pickupPincode) {
  const address = addressOf(order);
  const dimensions = shipmentDimensions(order);
  return {
    order_id: shipmozoOrderId, pickup_pincode: pin(pickupPincode), delivery_pincode: pin(address.postal || address.pincode),
    payment_type: order.payment_mode === "cod_advance" ? "COD" : "PREPAID", shipment_type: "FORWARD",
    order_amount: Math.round(Number(order.total_paise || 0) / 100), type_of_package: "SPS", rov_type: "ROV_OWNER",
    cod_amount: order.payment_mode === "cod_advance" ? String(Math.round(Number(order.cod_amount_paise || 0) / 100)) : "",
    weight: dimensions.weight_grams, dimensions: [{ no_of_box: "1", length: String(dimensions.length), width: String(dimensions.width), height: String(dimensions.height) }],
  };
}

function normalizeRates(rate, dimensions, pickupPincode, deliveryPincode) {
  return {
    pickup_pincode: String(pickupPincode), delivery_pincode: String(deliveryPincode), dimensions,
    couriers: options(rate.data).map((item) => ({
      ...item, courier_id: courierId(item), courier_name: item.courier_company || item.courier_company_service || item.courier || item.name || `Courier ${courierId(item)}`,
      cost: cost(item), available: item.available !== false && item.serviceable !== false,
    })).filter((item) => item.courier_id > 0 && item.available).sort((a, b) => a.cost - b.cost),
  };
}

export async function quoteShipmozo(order) {
  const config = settings();
  const dimensions = shipmentDimensions(order);
  const pickup = pin(config.pickupPincode);
  const delivery = pin(addressOf(order).postal || addressOf(order).pincode);
  if (!delivery) throw Object.assign(new Error("Delivery pincode is missing or invalid"), { status: 400 });
  let shipmozoOrderId = String(order.shipmozo_order_id || "");
  if (!shipmozoOrderId) {
    const pushed = await request("/push-order", { method: "POST", body: JSON.stringify(payload(order, config.warehouseId)) });
    shipmozoOrderId = String((pushed.data || {}).order_id || "");
  }
  if (!shipmozoOrderId) throw Object.assign(new Error("Shipmozo did not return a draft order id"), { status: 502 });
  const rate = await request("/rate-calculator", { method: "POST", body: JSON.stringify(ratePayload(order, shipmozoOrderId, config.pickupPincode)) });
  return { ...normalizeRates(rate, dimensions, pickup, delivery), shipmozo_order_id: shipmozoOrderId };
}

export async function acceptShipmozo(order, preferredCourierId) {
  const config = settings();
  let pushedData = {};
  let shipmozoOrderId = String(order.shipmozo_order_id || "");
  if (!shipmozoOrderId) {
    const pushed = await request("/push-order", { method: "POST", body: JSON.stringify(payload(order, config.warehouseId)) });
    pushedData = pushed.data || {};
    shipmozoOrderId = String(pushedData.order_id || "");
  }
  if (!shipmozoOrderId) throw Object.assign(new Error("Shipmozo did not return an order id"), { status: 502 });
  let selected = null;
  const rate = await request("/rate-calculator", { method: "POST", body: JSON.stringify(ratePayload(order, shipmozoOrderId, config.pickupPincode)) });
  const available = options(rate.data).filter((item) => courierId(item) > 0 && item.available !== false && item.serviceable !== false).sort((a, b) => cost(a) - cost(b));
  selected = preferredCourierId == null ? available[0] || null : available.find((item) => courierId(item) === preferredCourierId) || null;
  if (!selected) throw Object.assign(new Error(preferredCourierId == null ? "No serviceable courier rate was returned for this pincode" : "Selected courier is not available for this shipment"), { status: 400 });
  const assigned = (await request("/assign-courier", { method: "POST", body: JSON.stringify({ order_id: shipmozoOrderId, courier_id: courierId(selected) }) })).data || {};
  return { shipmozo_order_id: shipmozoOrderId, shipmozo_reference_id: String(pushedData.reference_id || shipmozoOrderId), courier_id: courierId(selected || assigned) || null, courier_cost: selected ? cost(selected) : null, awb: assigned.awb_number || null, tracking_number: assigned.awb_number || null, courier: assigned.courier_company || assigned.courier_company_service || assigned.courier || selected?.courier || null, lr_number: assigned.lr_number || null, order_status: "waiting_to_be_packed" };
}

export async function scheduleShipmozo(orderId) {
  const result = await request("/schedule-pickup", { method: "POST", body: JSON.stringify({ order_id: orderId }) });
  const data = result.data || {};
  return { awb: data.awb_number || null, tracking_number: data.awb_number || null, courier: data.courier || null, lr_number: data.lr_number || null };
}

export async function cancelShipmozo(orderId, awb) {
  const result = await request("/cancel-order", { method: "POST", body: JSON.stringify({ order_id: orderId, awb_number: Number(awb) || awb }) });
  return result.data || {};
}

export async function labelShipmozo(awb) {
  const result = await request(`/get-order-label/${encodeURIComponent(awb)}`);
  return Array.isArray(result.data) ? result.data[0] || {} : result.data || {};
}

export async function trackShipmozo(awb) {
  const result = await request(`/track-order?awb_number=${encodeURIComponent(awb)}`);
  return result.data || {};
}

function trackingText(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).toLowerCase();
  if (Array.isArray(value)) return value.map(trackingText).join(" ");
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${key} ${trackingText(item)}`).join(" ");
  return "";
}

export function normalizedTrackingStatus(tracking, fallback = "waiting_to_be_picked") {
  const explicit = [tracking.status, tracking.order_status, tracking.shipment_status, tracking.current_status, tracking.data?.status, tracking.data?.order_status].map((value) => String(value || "").toLowerCase()).filter(Boolean);
  const all = trackingText(tracking);
  if (explicit.some((value) => /cancel+ed|cancel+led/.test(value)) || /\bcancel+ed|cancel+led\b/.test(all)) return "cancelled";
  if (explicit.some((value) => value.includes("delivered")) || /\bdelivered\b/.test(all)) return "delivered";
  if (explicit.some((value) => /rto|return/.test(value)) || /\brto\b|return to origin/.test(all)) return "rto";
  if (explicit.some((value) => /out for delivery|in transit|picked|shipped/.test(value)) || /out for delivery|in transit|picked|shipped/.test(all)) return "shipped";
  return fallback;
}
