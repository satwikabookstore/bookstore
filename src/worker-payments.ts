import { sendOrderConfirmation, type OrderEmailItem } from "../server/orderEmail.js";
import { evaluateCoupon } from "./lib/coupons";
import { publicSupabaseFromEnv, quoteShippingRates } from "./worker-catalog";
import { readBinding, runtimeEnv } from "./worker-env";


const BAKED_KEY_ID = "__BAKED_RAZORPAY_KEY_ID__";

function readEnvValue(env: unknown, name: string) {
  return readBinding(env, name);
}

function baked(value: string) {
  return value.startsWith("__BAKED_") ? "" : value.trim();
}

function publicKeyId(env: unknown) {
  return (
    readEnvValue(env, "VITE_RAZORPAY_KEY_ID") ||
    readEnvValue(env, "RAZORPAY_KEY_ID") ||
    String(import.meta.env.VITE_RAZORPAY_KEY_ID || "").trim() ||
    baked(BAKED_KEY_ID)
  );
}

/** Runtime server environment only. Never baked into the build. */
function keySecret(env: unknown) {
  return readEnvValue(env, "RAZORPAY_KEY_SECRET");
}

function serviceCredentials(env: unknown) {
  const url = (
    readEnvValue(env, "SUPABASE_URL") ||
    readEnvValue(env, "VITE_SUPABASE_URL") ||
    String(import.meta.env.VITE_SUPABASE_URL || "")
  )
    .trim()
    .replace(/\/$/, "");
  const key = readEnvValue(env, "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { url, key };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function orderNumber() {
  return `SN-${crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

type PricedLine = { productId: string | null; name: string; price_paise: number; purchase_cost_paise: number | null; qty: number };

async function priceCart(body: unknown, env: unknown) {
  const config = publicSupabaseFromEnv(env);
  if (!config) throw Object.assign(new Error("Catalog is not configured"), { status: 503 });
  const cart = body && typeof body === "object" && Array.isArray((body as { cart?: unknown }).cart)
    ? ((body as { cart: { productId?: unknown; qty?: unknown }[] }).cart)
    : [];
  if (cart.length === 0) throw Object.assign(new Error("Your cart is empty"), { status: 400 });

  const response = await fetch(
    `${config.url}/rest/v1/products?select=id,slug,name,price_paise,purchase_cost_paise&active=eq.true`,
    {
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
        Accept: "application/json",
      },
    },
  );
  if (!response.ok) throw Object.assign(new Error("Could not price the cart"), { status: 502 });
  const products = (await response.json()) as Record<string, unknown>[];
  const bySlug = new Map(products.map((product) => [String(product["slug"] || ""), product]));

  const items: PricedLine[] = [];
  for (const line of cart) {
    const slug = typeof line.productId === "string" ? line.productId : "";
    const product = bySlug.get(slug);
    const price = Number(product?.["price_paise"]);
    if (!product || !Number.isFinite(price)) {
      throw Object.assign(new Error("A book in the cart is no longer available"), { status: 400 });
    }
    const qty = Math.min(10, Math.max(1, Math.round(Number(line.qty) || 1)));
    const id = product["id"];
    items.push({
      productId: typeof id === "string" ? id : null,
      name: String(product["name"] || slug),
      price_paise: price,
      purchase_cost_paise: product["purchase_cost_paise"] == null ? null : Number(product["purchase_cost_paise"]),
      qty,
    });
  }
  const subtotal = items.reduce((sum, item) => sum + item.price_paise * item.qty, 0);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const customer = record["customer"] && typeof record["customer"] === "object"
    ? (record["customer"] as Record<string, unknown>)
    : {};
  const address = customer["address"] && typeof customer["address"] === "object"
    ? (customer["address"] as Record<string, unknown>)
    : {};
  const pin = String(address["postal"] || record["pincode"] || "").replace(/\D/g, "").slice(0, 6);
  const quote = await quoteShippingRates(pin, subtotal, env);
  if (quote.serviceable === false) {
    throw Object.assign(new Error("Shipping is unavailable for this address"), { status: 400 });
  }
  const shipping = "shipping_charge_paise" in quote ? Number(quote.shipping_charge_paise || 0) : 0;
  const orderTotal = "order_total_paise" in quote ? Number(quote.order_total_paise || subtotal + shipping) : subtotal + shipping;
  return { items, subtotal, orderTotal, shipping };
}

function customerFrom(body: unknown) {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const customer = record["customer"] && typeof record["customer"] === "object"
    ? (record["customer"] as Record<string, unknown>)
    : {};
  const address = record["address"] && typeof record["address"] === "object"
    ? (record["address"] as Record<string, unknown>)
    : {};
  const name = String(customer["name"] || "").trim();
  const email = String(customer["email"] || "").trim();
  const phone = String(customer["phone"] || "").trim();
  const line1 = String(address["line1"] || address["address"] || "").trim();
  const city = String(address["city"] || "").trim();
  const postal = String(address["postal"] || "").trim();
  const country = String(address["country"] || "").trim();
  const state = String(address["state"] || "").trim();
  if (!name || !email || phone.replace(/\D/g, "").length < 10 || line1.length < 3 || !city || postal.length < 2) {
    throw Object.assign(new Error("Check the name, email, phone, and address"), { status: 400 });
  }
  return { name, email, phone, address: { line1, city, state, postal, country } };
}

async function razorpayRequest(env: unknown, path: string, init?: RequestInit) {
  const bound = runtimeEnv();
  const keyId = publicKeyId(bound);
  const secret = keySecret(bound);
  if (!keyId || !secret) {
    const names = Object.keys(bound || {}).join(", ") || "(none)";
    throw Object.assign(
      new Error(`RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing from the server environment. Env keys: ${names}`),
      { status: 500 },
    );
  }
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as {
    error?: { description?: string; reason?: string };
    id?: string;
    amount?: number;
    currency?: string;
    status?: string;
    order_id?: string;
    email?: string;
    notes?: Record<string, string>;
  };
  if (!response.ok) {
    const description = data.error?.description || data.error?.reason || `Razorpay request failed (${response.status})`;
    throw Object.assign(new Error(description), { status: response.status });
  }
  return data;
}

async function insertOrder(
  env: unknown,
  row: Record<string, unknown>,
  items: PricedLine[],
) {
  try {
    const service = serviceCredentials(env);
    if (!service) {
      console.error("[worker-payments] supabase insert skipped: SUPABASE_SERVICE_ROLE_KEY is not set");
      return null;
    }
    let payload = { ...row };
    let inserted: { id?: string } | null = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await fetch(`${service.url}/rest/v1/orders`, {
        method: "POST",
        headers: {
          apikey: service.key,
          Authorization: `Bearer ${service.key}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        const rows = (await response.json()) as { id?: string }[];
        inserted = rows[0] || null;
        break;
      }
      const text = await response.text();
      console.error("[worker-payments] supabase insert failed", response.status, text.slice(0, 300));
      const missing = text.match(/'([a-z0-9_]+)' column/i)?.[1];
      if (!missing || !(missing in payload)) return null;
      delete payload[missing];
    }
    if (!inserted?.id) return null;
    const itemsResponse = await fetch(`${service.url}/rest/v1/order_items`, {
      method: "POST",
      headers: {
        apikey: service.key,
        Authorization: `Bearer ${service.key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(
        items.map((item) => ({
          order_id: inserted?.id,
          ...(item.productId ? { product_id: item.productId } : {}),
          name_snapshot: item.name,
          price_paise_snapshot: item.price_paise,
          purchase_cost_snapshot_paise: item.purchase_cost_paise,
          financial_snapshot_at: new Date().toISOString(),
          quantity: item.qty,
        })),
      ),
    });
    if (!itemsResponse.ok) {
      const text = await itemsResponse.text();
      console.error("[worker-payments] supabase order_items insert failed", itemsResponse.status, text.slice(0, 300));
    }
    return inserted.id;
  } catch (error) {
    console.error("[worker-payments] supabase insert failed", error instanceof Error ? error.message : error);
    return null;
  }
}

async function createOrder(request: Request, env: unknown) {
  const body = await request.json().catch(() => ({}));
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (record["payment_mode"] && record["payment_mode"] !== "prepaid") {
    return json({ ok: false, error: "Only prepaid online payment is available" }, 400);
  }
  const customer = customerFrom(body);
  const priced = await priceCart(body, env);
  const couponCode = String(record["coupon_code"] || "").trim();
  let discountPaise = 0;
  let appliedCode = "";
  if (couponCode) {
    const coupon = await evaluateCoupon(env, couponCode, priced.subtotal);
    if (!coupon.ok) return json({ ok: false, error: coupon.error }, coupon.status);
    discountPaise = coupon.discount_paise;
    appliedCode = coupon.code;
  }
  const orderTotal = Math.max(0, priced.subtotal + priced.shipping - discountPaise);
  const charge = orderTotal;
  const amount = Math.round(Number(charge));
  if (!Number.isInteger(amount) || amount <= 0) {
    throw Object.assign(new Error("Razorpay amount must be a positive integer number of paise"), { status: 400 });
  }
  const balance = 0;
  const number = orderNumber();
  let storeOrderId: string | null = null;
  try {
    storeOrderId = await insertOrder(
    env,
    {
      customer_name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: {
        ...customer.address,
        order_number: number,
        ...(appliedCode ? { coupon_code: appliedCode, discount_paise: discountPaise } : {}),
      },
      total_paise: orderTotal,
      currency: "INR",
      payment_status: "pending",
      order_status: "pending",
      payment_method: "razorpay",
      ...(appliedCode ? { coupon_code: appliedCode, discount_paise: discountPaise } : {}),
    },
    priced.items,
    );
  } catch (error) {
    console.error("[worker-payments] supabase insert failed", error instanceof Error ? error.message : error);
  }

  const rzOrder = await razorpayRequest(env, "orders", {
    method: "POST",
    body: JSON.stringify({
      amount,
      currency: "INR",
      receipt: `rcpt_${number}`.slice(0, 40),
      notes: {
        order_number: number,
        payment_mode: "prepaid",
        advance_paise: "0",
        balance_due_paise: String(balance),
        total_paise: String(orderTotal),
        discount_paise: String(discountPaise),
        coupon_code: appliedCode,
        store_order_id: storeOrderId || "",
      },
    }),
  });

  return json({
    ok: true,
    id: rzOrder.id,
    amount: rzOrder.amount ?? charge,
    currency: rzOrder.currency || "INR",
    storeOrderId,
    orderNumber: number,
    payment_mode: "prepaid",
    advance_paise: 0,
    balance_due_paise: balance,
    total_paise: orderTotal,
    discount_paise: discountPaise,
    coupon_code: appliedCode || null,
    shipping_charge_paise: priced.shipping,
  });
}

async function hmacHex(secret: string, payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type PaidOrderRow = {
  id?: string;
  order_number?: string;
  email?: string;
  customer_name?: string;
  total_paise?: number;
  address?: Record<string, unknown> | null;
  order_items?: OrderEmailItem[];
  weight_grams?: number;
  payment_mode?: string;
  cod_amount_paise?: number;
};

async function verifyOrder(request: Request, env: unknown) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const orderId = String(body["razorpay_order_id"] || "");
  const paymentId = String(body["razorpay_payment_id"] || "");
  const signature = String(body["razorpay_signature"] || "");
  if (!orderId || !paymentId || !signature) {
    return json({ ok: false, error: "Missing payment fields" }, 400);
  }
  const secret = keySecret(env);
  if (!secret) {
    return json({ ok: false, error: "RAZORPAY_KEY_SECRET is missing from the server environment" }, 500);
  }
  const expected = await hmacHex(secret, `${orderId}|${paymentId}`);
  if (!safeEqual(expected, signature)) return json({ ok: false });

  const payment = await razorpayRequest(env, `payments/${paymentId}`);
  if (payment.order_id !== orderId || !["captured", "authorized"].includes(String(payment.status))) {
    return json({ ok: false, error: "Payment is not captured" });
  }
  const rzOrder = await razorpayRequest(env, `orders/${orderId}`);
  const notes = rzOrder.notes || {};
  const service = serviceCredentials(env);
  const storeOrderId = notes["store_order_id"] || "";
  let paidOrder: PaidOrderRow | null = null;
  let alreadyPaid = false;
  if (service && storeOrderId) {
    // Only the request that moves the order to "paid" gets the row back, so a repeated
    // verify call does not email the customer twice.
    const response = await fetch(
      `${service.url}/rest/v1/orders?id=eq.${encodeURIComponent(storeOrderId)}&payment_status=neq.paid&select=*,order_items(*)`,
      {
        method: "PATCH",
        headers: {
          apikey: service.key,
          Authorization: `Bearer ${service.key}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          payment_status: "paid",
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
        }),
      },
    ).catch(() => undefined);
    if (response?.ok) {
      const rows = (await response.json().catch(() => [])) as PaidOrderRow[];
      paidOrder = rows[0] || null;
      alreadyPaid = !paidOrder;
    }
  }
  if (!alreadyPaid) {
    // Awaited because a serverless function may be frozen once it has responded.
    // If the database row is unavailable, fall back to the email Razorpay holds.
    await sendOrderConfirmation({
      email: paidOrder?.["email"] || payment.email || "",
      name: paidOrder?.["customer_name"] || "",
      orderNumber: notes["order_number"] || null,
      totalPaise: Number(paidOrder?.["total_paise"] ?? notes["total_paise"] ?? payment.amount ?? 0),
      items: paidOrder?.["order_items"] || [],
      address: paidOrder?.["address"] || null,
    });
  }
  const number = notes["order_number"] || null;
  const paymentMode = notes["payment_mode"] === "cod_advance" ? "cod_advance" : "prepaid";
  return json({
    ok: true,
    storeOrderId: storeOrderId || null,
    orderNumber: number,
    payment_mode: paymentMode,
    advance_paise: Number(notes["advance_paise"] || 0),
    balance_due_paise: Number(notes["balance_due_paise"] || 0),
    total_paise: Number(notes["total_paise"] || payment.amount || 0),
    confirmation_message:
      paymentMode === "cod_advance"
        ? `Order ${number}. The ₹100 advance is paid. The rest is collected on delivery.`
        : `Order ${number}. Payment received.`,
  });
}

/** Public Razorpay key plus order create/verify when Express is not deployed. */
export async function publicPaymentResponse(request: Request, env: unknown): Promise<Response | null> {
  const bound = runtimeEnv();
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/razorpay/key" && request.method === "GET") {
    return json({ keyId: publicKeyId(bound) });
  }
  if (pathname === "/api/razorpay/order" && request.method === "POST") {
    try {
      return await createOrder(request, bound);
    } catch (error) {
      const status = typeof error === "object" && error && "status" in error ? Number(error.status) || 500 : 500;
      const message = error instanceof Error ? error.message : "Could not create Razorpay order";
      console.error("[worker-payments]", message);
      return json({ ok: false, error: message }, status);
    }
  }
  if (pathname === "/api/razorpay/verify" && request.method === "POST") {
    try {
      return await verifyOrder(request, bound);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Verification failed";
      console.error("[worker-payments]", message);
      return json({ ok: false, error: message }, 500);
    }
  }
  return null;
}
