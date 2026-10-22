import { readBinding } from "@/worker-env";

export type AppliedCoupon = {
  ok: true;
  code: string;
  discount_type: "percentage" | "flat";
  discount_value: number;
  discount_paise: number;
  subtotal_paise: number;
  total_paise: number;
};

export type CouponResult = AppliedCoupon | { ok: false; status: number; error: string };

type CouponRow = {
  code?: unknown;
  discount_type?: unknown;
  discount_value?: unknown;
  min_order_value?: unknown;
  is_active?: unknown;
  expires_at?: unknown;
};

function serviceCredentials(env: unknown) {
  const url = (readBinding(env, "SUPABASE_URL") || readBinding(env, "VITE_SUPABASE_URL")).replace(/\/$/, "");
  const key = readBinding(env, "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { url, key };
}

function rupeeLabel(rupees: number) {
  const whole = Math.round(rupees);
  const text = Math.abs(rupees - whole) < 0.001 ? String(whole) : rupees.toFixed(2);
  return `₹${text}`;
}

/** Merchandise discount in paise. Flat coupon values are rupees. */
export function discountPaiseFor(type: string, value: number, subtotalPaise: number) {
  const raw = type === "percentage"
    ? Math.round(subtotalPaise * value / 100)
    : Math.round(value * 100);
  return Math.min(Math.max(0, subtotalPaise), Math.max(0, raw));
}

export async function evaluateCoupon(env: unknown, code: unknown, cartSubtotal: unknown): Promise<CouponResult> {
  const normalized = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,40}$/.test(normalized)) {
    return { ok: false, status: 400, error: "Invalid coupon code" };
  }
  const subtotalPaise = Math.round(Number(cartSubtotal));
  if (!Number.isFinite(subtotalPaise) || subtotalPaise < 0) {
    return { ok: false, status: 400, error: "Cart total is missing" };
  }

  const service = serviceCredentials(env);
  if (!service) {
    console.error("[coupons] SUPABASE_SERVICE_ROLE_KEY is not set");
    return { ok: false, status: 500, error: "Could not check that coupon" };
  }

  try {
    const response = await fetch(
      `${service.url}/rest/v1/coupons?code=ilike.${encodeURIComponent(normalized)}&select=code,discount_type,discount_value,min_order_value,is_active,expires_at&limit=1`,
      {
        headers: {
          apikey: service.key,
          Authorization: `Bearer ${service.key}`,
          Accept: "application/json",
        },
      },
    );
    if (!response.ok) {
      const text = await response.text();
      console.error("[coupons] lookup failed", response.status, text.slice(0, 300));
      return { ok: false, status: 500, error: "Could not check that coupon" };
    }
    const rows = (await response.json()) as CouponRow[];
    const row = rows[0];
    if (!row) return { ok: false, status: 400, error: "Invalid coupon code" };
    if (row.is_active !== true) return { ok: false, status: 400, error: "This coupon is not active" };

    if (typeof row.expires_at === "string" && row.expires_at) {
      const expires = Date.parse(row.expires_at);
      if (Number.isFinite(expires) && expires <= Date.now()) {
        return { ok: false, status: 400, error: "Coupon expired" };
      }
    }

    const type = row.discount_type === "flat" ? "flat" : row.discount_type === "percentage" ? "percentage" : "";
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
      code: typeof row.code === "string" && row.code.trim() ? row.code.trim().toUpperCase() : normalized,
      discount_type: type,
      discount_value: value,
      discount_paise: discountPaise,
      subtotal_paise: subtotalPaise,
      total_paise: subtotalPaise - discountPaise,
    };
  } catch (error) {
    console.error("[coupons]", error);
    return { ok: false, status: 500, error: "Could not check that coupon" };
  }
}
