/**
 * Delhivery One (B2C express) client.
 * Docs: https://one.delhivery.com/developer-portal/document/b2c
 *       https://delhivery-express-api-doc.readme.io/
 * Auth is a static token: Authorization: Token <DELHIVERY_API_TOKEN>
 * There is no login call and no retry.
 */

const BASES = {
  staging: "https://staging-express.delhivery.com",
  production: "https://track.delhivery.com",
};

const serviceabilityCache = new Map();
const CACHE_MS = 5 * 60 * 1000;

export function delhiveryEnv() {
  const env = String(process.env.DELHIVERY_ENV || "staging").trim().toLowerCase();
  return env === "production" ? "production" : "staging";
}

export function baseUrl() {
  return BASES[delhiveryEnv()];
}

export function hasDelhivery() {
  return Boolean(String(process.env.DELHIVERY_API_TOKEN || "").trim());
}

export function pickupPincode() {
  return String(process.env.DELHIVERY_PICKUP_PINCODE || "560102").replace(/\D/g, "").slice(0, 6);
}

export function pickupName() {
  return String(process.env.DELHIVERY_PICKUP_NAME || "").trim();
}

export function clientName() {
  return String(process.env.DELHIVERY_CLIENT_NAME || "").trim();
}

export function freeShippingThresholdPaise() {
  const raw = Number(process.env.FREE_SHIPPING_INR_PAISE);
  if (Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  return 626250;
}

export function codEnabled() {
  return String(process.env.DELHIVERY_COD_ENABLED || "").toLowerCase() === "true";
}

function sanitize(value) {
  return String(value ?? "")
    .replace(/Token\s+\S+/gi, "Token [redacted]")
    .slice(0, 400);
}

/** Strip characters Delhivery rejects: & # % ; \ */
export function cleanText(value, max = 200) {
  return String(value ?? "")
    .replace(/[&#%;\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function logDelhiveryError(step, err) {
  console.error(`[delhivery] ${step} failed`, {
    status: err?.status || null,
    message: sanitize(err?.message || "request failed"),
  });
}

function token() {
  const value = String(process.env.DELHIVERY_API_TOKEN || "").trim();
  if (!value) {
    throw Object.assign(new Error("Delhivery is not configured"), { status: 503 });
  }
  return value;
}

async function delhiveryFetch(path, { method = "GET", body, form = false } = {}) {
  const headers = {
    Authorization: `Token ${token()}`,
    Accept: "application/json",
  };
  let payload;
  if (form) {
    headers["Content-Type"] = "application/json";
    payload = body;
  } else if (body) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl()}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 300) };
  }

  if (!res.ok) {
    const err = new Error(sanitize(data.message || data.error || data.rmk || `Delhivery ${res.status}`));
    err.status = res.status >= 400 && res.status < 600 ? res.status : 502;
    throw err;
  }
  return data;
}

/**
 * GET /c/api/pin-codes/json/?filter_codes={pin}
 * The readme page shows "?parameter" as a placeholder. filter_codes is the
 * published query name used with this URL. Response flags are read from
 * delivery_codes[].postal_code (pre_paid, cash).
 */
export async function checkServiceability(pincode) {
  const pin = String(pincode || "").replace(/\D/g, "").slice(0, 6);
  if (pin.length !== 6) {
    throw Object.assign(new Error("Enter a valid 6-digit pincode"), { status: 400 });
  }
  const cached = serviceabilityCache.get(pin);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  let data;
  try {
    data = await delhiveryFetch(`/c/api/pin-codes/json/?filter_codes=${pin}`);
  } catch (err) {
    logDelhiveryError("pin-codes", err);
    throw err;
  }

  const row = data?.delivery_codes?.[0]?.postal_code || null;
  const prepaid = String(row?.pre_paid || "").toUpperCase() === "Y";
  const cod = String(row?.cash || row?.cod || "").toUpperCase() === "Y";
  const value = {
    pincode: pin,
    serviceable: Boolean(row) && (prepaid || cod),
    prepaid,
    cod,
    district: row?.district || null,
    state_code: row?.state_code || null,
  };
  serviceabilityCache.set(pin, { at: Date.now(), value });
  return value;
}

/**
 * GET /api/kinko/v1/invoice/charges/.json
 * Query from Delhivery FAQ: md=S|E, ss=Delivered|RTO|DTO, d_pin, o_pin, cgm (grams), pt=Pre-paid|COD.
 * Staging often returns 0. That is documented by Delhivery, not treated as a failure.
 */
export async function invoiceCharge({ deliveryPincode, weightGrams, cod = false }) {
  const qs = new URLSearchParams({
    md: "S",
    ss: "Delivered",
    d_pin: String(deliveryPincode),
    o_pin: pickupPincode(),
    cgm: String(Math.max(1, Math.round(Number(weightGrams) || 200))),
    pt: cod ? "COD" : "Pre-paid",
  });
  try {
    const data = await delhiveryFetch(`/api/kinko/v1/invoice/charges/.json?${qs}`);
    const amount = Number(data?.[0]?.total_amount ?? data?.total_amount ?? data?.[0]?.charge ?? NaN);
    return {
      amount_inr: Number.isFinite(amount) ? amount : null,
      raw_known: Number.isFinite(amount),
    };
  } catch (err) {
    logDelhiveryError("invoice/charges", err);
    throw err;
  }
}

/**
 * POST /api/cmu/create.json
 * Body must be the literal string format=json&data=<json> (FAQ: "format key missing in the post").
 * Waybill is left blank so Delhivery assigns one (FAQ method 1).
 */
export async function createPackage(dataObject) {
  const body = `format=json&data=${JSON.stringify(dataObject)}`;
  let data;
  try {
    data = await delhiveryFetch("/api/cmu/create.json", { method: "POST", form: true, body });
  } catch (err) {
    logDelhiveryError("cmu/create", err);
    throw err;
  }

  const pkg = Array.isArray(data.packages) ? data.packages[0] : null;
  const remarks = pkg?.remarks;
  const remarkText = Array.isArray(remarks) ? remarks.filter(Boolean).join("; ") : remarks || data.rmk || "";
  if (!data.success || !pkg || String(pkg.status || "").toLowerCase() !== "success" || !pkg.waybill) {
    const err = new Error(cleanText(remarkText || pkg?.status || "Delhivery did not return a waybill", 300));
    err.status = 502;
    logDelhiveryError("cmu/create", err);
    throw err;
  }
  return {
    awb: String(pkg.waybill),
    refnum: pkg.refnum ? String(pkg.refnum) : null,
    upload_wbn: data.upload_wbn ? String(data.upload_wbn) : null,
    client: pkg.client ? String(pkg.client) : null,
  };
}

/** GET /api/p/packing_slip?wbns={awb}&pdf=true — FAQ sample. PDF link field is not fully specified. */
export async function packingSlip(awb) {
  const qs = new URLSearchParams({ wbns: String(awb), pdf: "true" });
  let data;
  try {
    data = await delhiveryFetch(`/api/p/packing_slip?${qs}`);
  } catch (err) {
    logDelhiveryError("packing_slip", err);
    throw err;
  }
  const pkg = Array.isArray(data.packages) ? data.packages[0] : null;
  const url = pkg?.pdf_download_link || data.pdf_download_link || null;
  if (!url) {
    const err = new Error("Delhivery packing slip did not include a PDF link");
    err.status = 502;
    logDelhiveryError("packing_slip", err);
    throw err;
  }
  return { label_url: String(url) };
}

/** GET /api/v1/packages/json/?waybill={awb} */
export async function trackWaybill(awb) {
  let data;
  try {
    data = await delhiveryFetch(`/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`);
  } catch (err) {
    logDelhiveryError("packages/json", err);
    throw err;
  }
  const shipment = data?.ShipmentData?.[0]?.Shipment || null;
  const status = shipment?.Status || {};
  const scans = Array.isArray(shipment?.Scans) ? shipment.Scans : [];
  return {
    current_status: status.Status || null,
    status_type: status.StatusType || null,
    instructions: status.Instructions || null,
    activities: scans.slice(-8).map((scan) => {
      const detail = scan?.ScanDetail || scan || {};
      return {
        date: detail.ScanDateTime || detail.StatusDateTime || null,
        activity: detail.Scan || detail.Instructions || null,
        location: detail.ScannedLocation || detail.StatusLocation || null,
        status: detail.ScanType || detail.StatusType || null,
      };
    }),
  };
}

/** POST /api/backend/clientwarehouse/create/ */
export async function createWarehouse(payload) {
  try {
    return await delhiveryFetch("/api/backend/clientwarehouse/create/", {
      method: "POST",
      body: payload,
    });
  } catch (err) {
    logDelhiveryError("clientwarehouse/create", err);
    throw err;
  }
}

export function trackingUrlForAwb(awb) {
  if (!awb) return null;
  return `https://www.delhivery.com/track/package/${encodeURIComponent(awb)}`;
}

/** Map Delhivery Status / StatusType onto our order_status. StatusType RT is return (FAQ). */
export function mapDelhiveryStatus(status, statusType) {
  const type = String(statusType || "").toUpperCase();
  const s = String(status || "").toLowerCase();
  if (type === "RT" || type === "RTO" || s.includes("rto") || s.includes("return")) return "rto";
  if (s.includes("delivered")) return "delivered";
  if (s.includes("out for delivery")) return "out_for_delivery";
  if (s.includes("in transit") || s.includes("dispatched") || s.includes("pending")) return "in_transit";
  if (s.includes("manifest")) return "shipped";
  if (s.includes("cancel")) return "cancelled";
  return null;
}

export function parseWebhookPayload(body) {
  const shipment = body?.Shipment || body?.shipment || body || {};
  const statusObj = shipment.Status || {};
  return {
    awb: shipment.AWB || body?.AWB || null,
    orderId: shipment.ReferenceNo || body?.ReferenceNo || null,
    status: typeof statusObj === "string" ? statusObj : statusObj.Status || body?.Status || null,
    statusType: statusObj.StatusType || body?.StatusType || body?.ScanType || null,
  };
}

export function verifyWebhookToken(req) {
  const expected = String(process.env.DELHIVERY_WEBHOOK_TOKEN || "").trim();
  if (!expected) return false;
  const header = req.get("x-delhivery-token") || req.get("x-api-key") || "";
  const query = String(req.query?.token || "");
  return header === expected || query === expected;
}
