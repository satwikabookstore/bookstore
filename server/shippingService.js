import { getProductById } from "./productStore.js";
import {
  applyCarrierOutcome,
  getOrder,
  listOpenShipments,
  saveShippingProgress,
} from "./orderStore.js";
import { canShipOrder, shipmentPaymentFields } from "./codPricing.js";
import { getSettings } from "./settingsStore.js";
import {
  checkServiceability,
  cleanText,
  clientName,
  createPackage,
  freeShippingThresholdPaise,
  hasDelhivery,
  invoiceCharge,
  logDelhiveryError,
  mapDelhiveryStatus,
  packingSlip,
  pickupName,
  pickupPincode,
  trackWaybill,
  trackingUrlForAwb,
} from "./delhivery.js";

/** Flat worldwide rate when Delhivery does not cover the address. About $8. */
export function worldwideShippingPaise() {
  const raw = Number(process.env.WORLDWIDE_SHIPPING_INR_PAISE);
  if (Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  return 66800;
}

export function worldwideQuote({ cartSubtotalPaise = 0, weightGrams = 200, threshold }) {
  const free = Number(cartSubtotalPaise) >= threshold;
  const flat = worldwideShippingPaise();
  return {
    ok: true,
    serviceable: true,
    delhivery_serviceable: false,
    prepaid: true,
    cod: false,
    courier_name: "Worldwide shipping",
    etd: null,
    estimated_delivery_days: null,
    rate_paise: flat,
    shipping_charge_paise: free ? 0 : flat,
    charge_known: true,
    free_shipping: free,
    free_shipping_threshold_paise: threshold,
    weight_grams: Math.max(1, Math.round(Number(weightGrams) || 200)),
  };
}

export async function quoteShipping({ pincode, weightGrams, cartSubtotalPaise = 0 }) {
  const settings = await getSettings();
  const threshold = settings.free_shipping_threshold_paise ?? freeShippingThresholdPaise();
  const fallback = () => worldwideQuote({ cartSubtotalPaise, weightGrams, threshold });
  const pin = String(pincode || "").replace(/\D/g, "").slice(0, 6);

  if (!hasDelhivery() || pin.length !== 6) return fallback();

  let service;
  try {
    service = await checkServiceability(pin);
  } catch (err) {
    logDelhiveryError("pin-codes", err);
    return fallback();
  }
  if (!service.serviceable) return fallback();

  let charge;
  try {
    charge = await invoiceCharge({
      deliveryPincode: pin,
      weightGrams,
      cod: !service.prepaid && service.cod,
    });
  } catch (err) {
    logDelhiveryError("invoice/charges", err);
    return fallback();
  }
  const free = Number(cartSubtotalPaise) >= threshold;
  const ratePaise = charge.amount_inr == null ? null : Math.max(0, Math.round(charge.amount_inr * 100));

  return {
    ok: true,
    serviceable: true,
    delhivery_serviceable: true,
    prepaid: service.prepaid,
    cod: service.cod,
    courier_name: "Delhivery",
    etd: null,
    estimated_delivery_days: null,
    rate_paise: ratePaise,
    shipping_charge_paise: free ? 0 : ratePaise ?? 0,
    charge_known: charge.raw_known && ratePaise != null && ratePaise > 0,
    free_shipping: free,
    free_shipping_threshold_paise: threshold,
    weight_grams: Math.max(1, Math.round(Number(weightGrams) || 200)),
  };
}

async function parcelForOrder(order) {
  const items = order.order_items || order.items || [];
  let weight = 0;
  let maxL = 0;
  let maxB = 0;
  let sumH = 0;

  for (const item of items) {
    const qty = Number(item.quantity || item.qty) || 1;
    let product = null;
    if (item.product_id) {
      try {
        product = await getProductById(item.product_id);
      } catch {
        product = null;
      }
    }
    weight += (Number(product?.weight_grams) || 0) * qty;
    maxL = Math.max(maxL, Number(product?.length) || 0);
    maxB = Math.max(maxB, Number(product?.breadth) || 0);
    sumH += (Number(product?.height) || 0) * qty;
  }

  const weightGrams = Number(order.weight_grams) || weight;
  const dims = {
    length: maxL,
    breadth: maxB,
    height: sumH,
  };
  if (!(weightGrams > 0) || !(dims.length > 0) || !(dims.breadth > 0) || !(dims.height > 0)) {
    throw Object.assign(
      new Error("Order is missing weight or dimensions. Set weight_grams, length, breadth and height on the products."),
      { status: 400 },
    );
  }
  return { weightGrams, dims };
}

function assertPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  if (!/^[6-9]\d{9}$/.test(local)) {
    throw Object.assign(new Error("A valid 10-digit Indian phone number is required"), { status: 400 });
  }
  return local;
}

/**
 * Create one Delhivery shipment. Refuses when an AWB already exists.
 * Does not retry a failed call.
 */
export async function shipPaidOrder(orderId) {
  if (!hasDelhivery()) {
    throw Object.assign(new Error("Delhivery is not configured"), { status: 503 });
  }
  if (!pickupName() || !clientName()) {
    throw Object.assign(
      new Error("DELHIVERY_PICKUP_NAME and DELHIVERY_CLIENT_NAME are required"),
      { status: 503 },
    );
  }
  if (pickupPincode().length !== 6) {
    throw Object.assign(new Error("DELHIVERY_PICKUP_PINCODE must be 6 digits"), { status: 503 });
  }

  const order = await getOrder(orderId);
  const shipGate = canShipOrder(order);
  if (!shipGate.ok) {
    throw Object.assign(new Error(shipGate.error), { status: shipGate.status });
  }
  const isCod = shipGate.cod;

  const items = order.order_items || order.items || [];
  if (!items.length) throw Object.assign(new Error("Order has no line items"), { status: 400 });

  const phone = assertPhone(order.phone);
  const { weightGrams, dims } = await parcelForOrder(order);
  const addr = order.address || {};
  const country = String(addr.country || "India").trim().toLowerCase();
  const india = country === "india" || country === "in" || country === "bharat";
  if (!india) {
    throw Object.assign(
      new Error("Delhivery only delivers inside India. Ship this order with another carrier."),
      { status: 400 },
    );
  }
  const pin = String(addr.postal || addr.pincode || "").replace(/\D/g, "").slice(0, 6);
  if (pin.length !== 6) {
    throw Object.assign(new Error("Order is missing a valid 6-digit pincode"), { status: 400 });
  }

  let service;
  try {
    service = await checkServiceability(pin);
  } catch (err) {
    logDelhiveryError("pin-codes", err);
    throw Object.assign(new Error("Delhivery coverage could not be confirmed. No shipment was created."), {
      status: 502,
    });
  }
  if (isCod && !service.cod) {
    throw Object.assign(new Error("This pincode is not serviceable for Cash on Delivery"), { status: 400 });
  }
  if (!isCod && !service.prepaid) {
    throw Object.assign(
      new Error("Delhivery does not cover this PIN. Ship this order with another carrier."),
      { status: 400 },
    );
  }

  const pay = shipmentPaymentFields(order);
  const description = cleanText(items.map((item) => item.name_snapshot || "Item").join(", "), 200);
  const payload = {
    shipments: [
      {
        name: cleanText(order.customer_name || "Customer", 100),
        add: cleanText(addr.line1 || addr.address || "", 200),
        pin,
        city: cleanText(addr.city || "", 50),
        state: cleanText(addr.state || addr.city || "", 50),
        country: "India",
        phone,
        order: String(order.id).replace(/-/g, "").slice(0, 20),
        payment_mode: pay.payment_mode,
        products_desc: description || "Jewelry",
        hsn_code: String(process.env.DELHIVERY_HSN_CODE || ""),
        cod_amount: pay.cod_amount,
        total_amount: pay.total_amount,
        quantity: String(items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)),
        waybill: "",
        weight: String(Math.round(weightGrams)),
        shipment_length: String(dims.length),
        shipment_width: String(dims.breadth),
        shipment_height: String(dims.height),
        seller_gst_tin: String(process.env.DELHIVERY_SELLER_GST_TIN || ""),
        shipping_mode: "Surface",
        address_type: "home",
      },
    ],
    pickup_location: { name: pickupName() },
    client: clientName(),
  };

  const created = await createPackage(payload);
  let saved = await saveShippingProgress(order.id, {
    awb: created.awb,
    courier: "Delhivery",
    tracking_number: created.awb,
    tracking_url: trackingUrlForAwb(created.awb),
    shiprocket_order_id: created.refnum || payload.shipments[0].order,
    shiprocket_shipment_id: created.upload_wbn,
    order_status: "shipped",
    weight_grams: Math.round(weightGrams),
  });

  const warnings = [];
  try {
    const label = await packingSlip(created.awb);
    saved = await saveShippingProgress(order.id, { label_url: label.label_url });
  } catch (err) {
    warnings.push("label");
    logDelhiveryError("packing_slip", err);
  }

  return { order: saved, warnings };
}

export async function refreshTracking(order) {
  if (!order?.awb || !hasDelhivery()) return { order, changed: false, tracking: null };
  const tracking = await trackWaybill(order.awb);
  const next = mapDelhiveryStatus(tracking.current_status, tracking.status_type);
  if (!next) return { order, changed: false, tracking };
  const settings = await getSettings();
  const result = await applyCarrierOutcome(order, next, { refundOnRto: settings.cod_refund_on_rto });
  return { order: result.order, changed: result.changed, tracking };
}

let syncing = false;

export async function syncOpenShipments() {
  if (syncing || !hasDelhivery()) return;
  syncing = true;
  try {
    const rows = await listOpenShipments();
    for (const row of rows) {
      try {
        await refreshTracking(row);
      } catch (err) {
        logDelhiveryError(`track ${row.id}`, err);
      }
    }
  } finally {
    syncing = false;
  }
}
