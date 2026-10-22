import { getServiceClient } from "./supabase.js";

function rupeeLabel(rupees) {
  const whole = Math.round(rupees);
  const text = Math.abs(rupees - whole) < 0.001 ? String(whole) : rupees.toFixed(2);
  return `₹${text}`;
}

export function discountPaiseFor(type, value, subtotalPaise) {
  const raw = type === "percentage"
    ? Math.round(subtotalPaise * value / 100)
    : Math.round(value * 100);
  return Math.min(Math.max(0, subtotalPaise), Math.max(0, raw));
}

/** Flat coupon values are rupees. cartSubtotal is paise. */
export async function evaluateCoupon(code, cartSubtotal) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,40}$/.test(normalized)) {
    return { ok: false, status: 400, error: "Invalid coupon code" };
  }
  const subtotalPaise = Math.round(Number(cartSubtotal));
  if (!Number.isFinite(subtotalPaise) || subtotalPaise < 0) {
    return { ok: false, status: 400, error: "Cart total is missing" };
  }

  const supabase = getServiceClient();
  if (!supabase) {
    console.error("[coupons] SUPABASE_SERVICE_ROLE_KEY is not set");
    return { ok: false, status: 500, error: "Could not check that coupon" };
  }

  const { data, error } = await supabase
    .from("coupons")
    .select("code,discount_type,discount_value,min_order_value,is_active,expires_at")
    .ilike("code", normalized)
    .limit(1);
  if (error) {
    console.error("[coupons] lookup failed", error.message);
    return { ok: false, status: 500, error: "Could not check that coupon" };
  }

  const row = data?.[0];
  if (!row) return { ok: false, status: 400, error: "Invalid coupon code" };
  if (row.is_active !== true) return { ok: false, status: 400, error: "This coupon is not active" };
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    return { ok: false, status: 400, error: "Coupon expired" };
  }

  const type = row.discount_type === "flat" || row.discount_type === "percentage" ? row.discount_type : "";
  const value = Number(row.discount_value);
  if (!type || !Number.isFinite(value) || value <= 0 || (type === "percentage" && value > 100)) {
    return { ok: false, status: 400, error: "This coupon is not valid" };
  }

  const minimum = row.min_order_value == null || row.min_order_value === "" ? null : Number(row.min_order_value);
  if (minimum != null && Number.isFinite(minimum) && minimum > 0 && subtotalPaise < Math.round(minimum * 100)) {
    return { ok: false, status: 400, error: `Minimum order of ${rupeeLabel(minimum)} required` };
  }

  const discountPaise = discountPaiseFor(type, value, subtotalPaise);
  if (discountPaise <= 0) return { ok: false, status: 400, error: "This coupon does not apply to this order" };

  return {
    ok: true,
    code: String(row.code || normalized).trim().toUpperCase(),
    discount_type: type,
    discount_value: value,
    discount_paise: discountPaise,
    subtotal_paise: subtotalPaise,
    total_paise: subtotalPaise - discountPaise,
  };
}

export function couponRowFromBody(body = {}) {
  const code = String(body.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,40}$/.test(code)) return { error: "Use 2–40 letters or numbers" };
  const discountType = body.discount_type === "flat" || body.discount_type === "percentage" ? body.discount_type : "";
  if (!discountType) return { error: "Choose percentage or flat" };
  const discountValue = Number(body.discount_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) return { error: "Enter a discount value" };
  if (discountType === "percentage" && discountValue > 100) return { error: "Percentage cannot be more than 100" };
  const rawMin = body.min_order_value;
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
      is_active: body.is_active !== false && body.is_active !== "false",
    },
  };
}

export async function listCoupons() {
  const supabase = getServiceClient();
  if (!supabase) throw Object.assign(new Error("SUPABASE_SERVICE_ROLE_KEY is not set"), { status: 503 });
  let result = await supabase
    .from("coupons")
    .select("id,code,discount_type,discount_value,min_order_value,is_active,expires_at,created_at")
    .order("created_at", { ascending: false });
  if (result.error && /created_at/i.test(result.error.message || "")) {
    result = await supabase
      .from("coupons")
      .select("id,code,discount_type,discount_value,min_order_value,is_active,expires_at")
      .order("id", { ascending: false });
  }
  if (result.error) {
    console.error("[coupons] list failed", result.error.message);
    throw Object.assign(new Error("Could not load coupons"), { status: 500 });
  }
  return result.data || [];
}

export async function createCoupon(body) {
  const parsed = couponRowFromBody(body);
  if (parsed.error) throw Object.assign(new Error(parsed.error), { status: 400 });
  const supabase = getServiceClient();
  if (!supabase) throw Object.assign(new Error("SUPABASE_SERVICE_ROLE_KEY is not set"), { status: 503 });
  const { data, error } = await supabase.from("coupons").insert(parsed.row).select("*").single();
  if (error) {
    if (/duplicate|23505/i.test(error.message || "")) {
      throw Object.assign(new Error("This coupon code already exists"), { status: 400 });
    }
    console.error("[coupons] create failed", error.message);
    throw Object.assign(new Error("Could not create coupon"), { status: 400 });
  }
  return data;
}
