declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

import { apiUrl } from "@/lib/api";

export function hasRazorpayKey() {
  return Boolean(import.meta.env.VITE_RAZORPAY_KEY_ID);
}

let keyRequest: Promise<string> | null = null;

/** Build-time key, or the public key served by the worker at runtime. */
export function loadRazorpayKey() {
  const baked = String(import.meta.env.VITE_RAZORPAY_KEY_ID || "").trim();
  if (baked) return Promise.resolve(baked);
  if (!keyRequest) {
    keyRequest = fetch(apiUrl("/api/razorpay/key"))
      .then((res) => res.json().catch(() => ({})))
      .then((data: { keyId?: unknown }) => (typeof data.keyId === "string" ? data.keyId.trim() : ""))
      .catch(() => "");
  }
  return keyRequest;
}

export function loadRazorpayScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Razorpay"));
    document.body.appendChild(script);
  });
}

type CartLine = { productId: string; qty: number };

export type CheckoutCustomer = {
  name: string;
  email: string;
  phone: string;
  address: {
    line1: string;
    city: string;
    postal: string;
    country: string;
    state?: string;
    line2?: string;
  };
};

export type RazorpayOrderResponse = {
  id: string;
  amount: number;
  currency: string;
  storeOrderId?: string;
  orderNumber?: string;
  payment_mode?: "prepaid" | "cod_advance";
  advance_paise?: number;
  balance_due_paise?: number;
  total_paise?: number;
  shipping_charge_paise?: number;
};

export async function createRazorpayOrder(
  cart: CartLine[],
  customer: CheckoutCustomer,
  opts?: {
    paymentMode?: "prepaid" | "cod_advance";
    idempotencyKey?: string;
    codTermsAccepted?: boolean;
    couponCode?: string;
  },
) {
  const res = await fetch(apiUrl("/api/razorpay/order"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      cart,
      customer: {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
      },
      address: customer.address,
      payment_mode: opts?.paymentMode || "prepaid",
      cod_terms_accepted: opts?.codTermsAccepted === true,
      ...(opts?.couponCode ? { coupon_code: opts.couponCode } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(data.error || "Could not create Razorpay order");
  }
  return data as RazorpayOrderResponse;
}

export async function verifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}) {
  const res = await fetch(apiUrl("/api/razorpay/verify"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Verification request failed");
  return data as {
    ok: boolean;
    storeOrderId?: string;
    orderNumber?: string;
    payment_mode?: "prepaid" | "cod_advance";
    advance_paise?: number;
    balance_due_paise?: number;
    total_paise?: number;
    confirmation_message?: string | null;
  };
}

export type RazorpayPayResult =
  | {
      status: "paid";
      paymentId: string;
      orderId: string;
      orderNumber?: string;
      storeOrderId?: string;
      paymentMode?: "prepaid" | "cod_advance";
      advancePaise?: number;
      balanceDuePaise?: number;
      totalPaise?: number;
      confirmationMessage?: string | null;
    }
  | { status: "cancelled" }
  | { status: "failed"; message: string };

/** Open Razorpay Checkout modal (test/live). Amount comes from the server order. */
export async function openRazorpayCheckout(opts: {
  cart: CartLine[];
  customer: CheckoutCustomer;
  paymentMode?: "prepaid" | "cod_advance";
  idempotencyKey?: string;
  codTermsAccepted?: boolean;
  couponCode?: string;
}): Promise<RazorpayPayResult> {
  const key = await loadRazorpayKey();
  if (!key) throw new Error("Razorpay key is not set on the live site");

  await loadRazorpayScript();
  const order = await createRazorpayOrder(opts.cart, opts.customer, {
    paymentMode: opts.paymentMode,
    idempotencyKey: opts.idempotencyKey,
    codTermsAccepted: opts.codTermsAccepted,
    couponCode: opts.couponCode,
  });

  return new Promise((resolve) => {
    const rzp = new window.Razorpay!({
      key,
      amount: order.amount,
      currency: order.currency,
      name: "Satwika Book Store",
      description: order.payment_mode === "cod_advance" ? "Cash on Delivery advance" : "Secure checkout",
      order_id: order.id,
      prefill: {
        name: opts.customer.name,
        email: opts.customer.email,
        contact: opts.customer.phone,
      },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          const result = await verifyRazorpayPayment(response);
          if (result.ok) {
            resolve({
              status: "paid",
              paymentId: response.razorpay_payment_id,
              orderId: response.razorpay_order_id,
              orderNumber: result.orderNumber || order.orderNumber,
              storeOrderId: result.storeOrderId || order.storeOrderId,
              paymentMode: result.payment_mode || order.payment_mode,
              advancePaise: result.advance_paise ?? order.advance_paise,
              balanceDuePaise: result.balance_due_paise ?? order.balance_due_paise,
              totalPaise: result.total_paise ?? order.total_paise,
              confirmationMessage: result.confirmation_message,
            });
          } else {
            resolve({ status: "failed", message: "Payment signature check failed" });
          }
        } catch (err) {
          resolve({
            status: "failed",
            message: err instanceof Error ? err.message : "Verification failed",
          });
        }
      },
      modal: {
        ondismiss: () => resolve({ status: "cancelled" }),
      },
      theme: { color: "#1a1714" },
    });

    rzp.on("payment.failed", (resp) => {
      resolve({
        status: "failed",
        message: resp.error?.description || "Razorpay payment failed",
      });
    });

    rzp.open();
  });
}
