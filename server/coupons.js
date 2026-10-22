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
