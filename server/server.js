import "dotenv/config";
import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import Razorpay from "razorpay";
import { createOrder, markPaidIdempotent, updateOrder, findByGatewayOrderId } from "./orders.js";
import { createPayPalOrder, capturePayPalOrder } from "./paypal.js";
import { computeCartFromDb, listProducts } from "./productStore.js";
import { confirmationCopy } from "./codPricing.js";
import { prepareIndiaCheckout, previewIndiaCheckout } from "./checkoutPricing.js";
import { getSettings, publicCodSettings } from "./settingsStore.js";
import {
  attachRazorpayOrderId,
  createCheckoutOrder,
  expireAdvanceOrders,
  findByIdempotencyKey,
  getOrder,
  markOrderPaidIdempotent,
  publicOrderNumber,
  trackOrder,
  listOrdersByPhone,
} from "./orderStore.js";
import { sendOrderConfirmation } from "./orderEmail.js";
import { adminRouter } from "./adminRoutes.js";
import { hasSupabase } from "./supabase.js";
import { listPublishedReviews, reviewStats } from "./reviewStore.js";
import { evaluateCoupon } from "./coupons.js";
import { listCategories } from "./categoryStore.js";
import { trackShipmozo } from "./shipmozo.js";

const rateHits = new Map();
function rateLimit(ip, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  const hits = (rateHits.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) return false;
  hits.push(now);
  rateHits.set(ip, hits);
  return true;
}

const orderHits = new Map();
function orderRateLimit(ip, limit = 8, windowMs = 60_000) {
  const now = Date.now();
  const hits = (orderHits.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) return false;
  hits.push(now);
  orderHits.set(ip, hits);
  return true;
}

const PORT = Number(process.env.PORT) || 5000;
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://screenshot-to-pixel.ankit-kumar-21d.workers.dev",
];

function allowedOrigins() {
  const fromEnv = String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_ALLOWED_ORIGINS;
}

function logSafe(scope, err) {
  const message =
    (err && typeof err === "object" && (err.message || err.error?.description)) ||
    (typeof err === "string" ? err : "request failed");
  console.error(`[${scope}]`, {
    status: err?.status || err?.statusCode || err?.response?.status || null,
    message: String(message).replace(/Token\s+\S+/gi, "Token [redacted]").slice(0, 300),
  });
}

/** Email the customer once, when the order first becomes paid. Does not delay the response. */
async function emailPaidOrder({ order, alreadyPaid }) {
  if (!order || alreadyPaid) return;
  try {
    const full = (await getOrder(order.id)) || order;
    await sendOrderConfirmation({
      email: full.email,
      name: full.customer_name,
      orderNumber: publicOrderNumber(full),
      totalPaise: full.total_paise,
      items: full.order_items || full.items || [],
      address: full.address,
    });
  } catch (err) {
    logSafe("order-email", err);
  }
}

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      const isLocalDev =
        process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || "");
      if (!origin || isLocalDev || allowedOrigins().includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
  }),
);

function requireRazorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) {
    const err = new Error("Razorpay keys not configured");
    err.status = 500;
    throw err;
  }
  return new Razorpay({ key_id, key_secret });
}

// --- Webhook MUST use raw body, mounted before express.json() ---
app.post(
  "/api/razorpay/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret || secret === "replace_me") {
        return res.status(500).json({ ok: false, error: "RAZORPAY_WEBHOOK_SECRET missing" });
      }

      const signature = req.headers["x-razorpay-signature"];
      if (!signature || typeof signature !== "string") {
        return res.status(400).json({ ok: false, error: "Missing x-razorpay-signature" });
      }

      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body ?? "");
      const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

      const a = Buffer.from(expected);
      const b = Buffer.from(signature);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(400).json({ ok: false, error: "Invalid webhook signature" });
      }

      const event = JSON.parse(rawBody.toString("utf8"));

      if (event.event === "payment.captured") {
        const payment = event.payload?.payment?.entity;
        if (!payment) {
          return res.status(400).json({ ok: false, error: "Missing payment entity" });
        }

        const result = await markOrderPaidIdempotent({
          razorpayOrderId: payment.order_id,
          razorpayPaymentId: payment.id,
          amountPaise: Number(payment.amount),
        });
        void emailPaidOrder(result);

        // Keep legacy JSON ledger in sync
        markPaidIdempotent({
          gateway: "razorpay",
          orderId: payment.order_id ?? null,
          paymentId: payment.id,
          amount: payment.amount,
          currency: payment.currency ?? "INR",
        });

        return res.json({
          ok: true,
          alreadyPaid: result.alreadyPaid,
          orderId: result.order?.id ?? null,
          status: result.order?.payment_status ?? null,
        });
      }

      return res.json({ ok: true, ignored: event.event });
    } catch (err) {
      logSafe("razorpay/webhook", err);
      return res.status(500).json({ ok: false, error: "Webhook handler failed" });
    }
  },
);

app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    mode: String(process.env.RAZORPAY_KEY_ID || "").startsWith("rzp_live_") ? "live" : "test/sandbox",
    supabase: hasSupabase(),
    shipping: "manual",
  });
});

/** Manual shipping estimate. No courier API is called. */
app.get("/api/shipping/rates", async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  if (!rateLimit(ip)) {
    return res.status(429).json({ ok: false, serviceable: false, error: "Too many rate checks. Try again in a minute." });
  }
  try {
    const cartSubtotalPaise = Number(req.query.subtotal_paise) || 0;
    const threshold = null;
    const free = true;
    const shipping = 0;
    res.json({
      ok: true,
      serviceable: true,
      prepaid: true,
      cod: false,
      courier_name: "Manual fulfilment",
      etd: "Tracking is shared after dispatch",
      shipping_charge_paise: shipping,
      order_total_paise: cartSubtotalPaise + shipping,
      free_shipping: free,
      free_shipping_threshold_paise: threshold,
    });
  } catch (err) {
    console.error("[shipping/rates]", err.message || "failed");
    res.status(err.status || 500).json({
      ok: false,
      serviceable: false,
      error: err.message || "Could not fetch shipping rates",
    });
  }
});

/** Checkout quote priced from the database. Client amounts are ignored. */
app.post("/api/shipping/rates", async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  if (!rateLimit(ip)) {
    return res.status(429).json({ ok: false, serviceable: false, error: "Too many rate checks. Try again in a minute." });
  }
  try {
    const quote = await previewIndiaCheckout(req.body ?? {});
    res.json(quote);
  } catch (err) {
    console.error("[shipping/rates]", err.message || "failed");
    res.status(err.status || 500).json({
      ok: false,
      serviceable: false,
      error: err.message || "Could not fetch shipping rates",
    });
  }
});

app.get("/api/settings/cod", async (_req, res) => {
  try {
    const settings = await getSettings();
    res.json({ ok: true, ...publicCodSettings(settings) });
  } catch (err) {
    res.status(500).json({ ok: false, error: "Could not load settings" });
  }
});

app.post("/api/shipping/webhook", (_req, res) => {
  res.status(410).json({ ok: false, error: "Shipmozo webhooks are not documented; use the protected /api/shipping/sync polling endpoint." });
});

/** Public catalog — active products only (DB or local seed). */
app.get("/api/products", async (_req, res) => {
  try {
    const products = await listProducts({ includeInactive: false });
    res.json({
      ok: true,
      products: products.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        description: p.description,
        tagline: p.tagline,
        price_paise: p.price_paise,
        amountInrPaise: p.price_paise,
        amountUsd: p.amountUsd,
        priceUsd: p.priceUsd,
        stock: p.stock,
        category: p.category,
        mrp_paise: p.mrp_paise,
        author: p.author,
        publisher: p.publisher,
        isbn: p.isbn,
        language: p.language,
        pages: p.pages,
        edition: p.edition,
        format: p.format,
        featured: p.featured,
        image_url: p.image_url,
        images: p.images,
        finishes: p.finishes,
        styles: p.styles,
        lengths: p.lengths,
        weight_grams: p.weight_grams,
        length: p.length,
        breadth: p.breadth,
        height: p.height,
        active: p.active,
        rating: p.rating,
        reviews: p.reviews,
        benefits: p.benefits,
        highlight: p.highlight,
      })),
    });
  } catch (err) {
    logSafe("products", err);
    res.status(500).json({ ok: false, error: "Failed to list products" });
  }
});

/** Public book categories — active categories only. */
app.get("/api/categories", async (_req, res) => {
  try {
    const categories = await listCategories({ includeInactive: false });
    res.json({ ok: true, categories });
  } catch (err) {
    logSafe("categories", err);
    res.status(500).json({ ok: false, error: "Failed to list categories" });
  }
});

app.get("/api/products/:slug", async (req, res) => {
  try {
    const products = await listProducts({ includeInactive: false });
    const product = products.find((p) => p.slug === req.params.slug);
    if (!product) return res.status(404).json({ ok: false, error: "Not found" });
    res.json({ ok: true, product });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/** Public reviews — published + permission only */
app.get("/api/reviews", async (_req, res) => {
  try {
    const reviews = await listPublishedReviews();
    const stats = reviewStats(reviews);
    res.json({ ok: true, reviews, ...stats });
  } catch (err) {
    logSafe("reviews", err);
    res.status(500).json({ ok: false, error: "Failed to list reviews" });
  }
});

app.use("/api/admin", adminRouter);

/** Persist a checkout order (UPI / QR) into Supabase or local store. */
app.post("/api/checkout/order", async (req, res) => {
  try {
    const body = req.body ?? {};
    const customer = body.customer ?? {};
    const address = body.address ?? {};
    const totals = await computeCartFromDb(body);
    const storeOrder = await createCheckoutOrder({
      customer: {
        name: customer.name || body.name,
        phone: customer.phone || body.phone,
        email: customer.email || body.email,
      },
      address,
      totals,
      payment_method: body.payment_method || "upi",
    });
    const orderNumber = publicOrderNumber(storeOrder);
    res.json({
      ok: true,
      storeOrderId: storeOrder.id,
      orderNumber,
      amountInrPaise: storeOrder.total_paise,
    });
  } catch (err) {
    logSafe("checkout/order", err);
    const status = err.status || 500;
    res.status(status).json({ ok: false, error: err.message || "Failed to create order" });
  }
});

/** Public: all paid orders for a phone number, so the customer can pick one to track. */
app.post("/api/orders/by-phone", async (req, res) => {
  try {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    if (!rateLimit(`phone:${ip}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, error: "Too many attempts. Please try again in a minute." });
    }
    const digits = String(req.body?.phone ?? "").replace(/\D/g, "");
    if (digits.length < 10) {
      return res.status(400).json({ ok: false, error: "Enter a valid 10-digit phone number" });
    }
    const orders = await listOrdersByPhone(digits);
    res.json({ ok: true, orders });
  } catch (err) {
    logSafe("orders/by-phone", err);
    res.status(500).json({ ok: false, error: "Could not look up orders" });
  }
});

/** Public track — order number (or UUID) + phone (email still accepted). */
app.post("/api/orders/track", async (req, res) => {
  try {
    const { orderNumber, phone, email } = req.body ?? {};
    let order = await trackOrder({ orderNumber, phone, email });
    if (!order) {
      return res.json({ ok: false, found: false });
    }
    let live = {};
    if (order.awb || order.tracking_number) {
      try {
        live = await trackShipmozo(order.awb || order.tracking_number);
      } catch (error) {
        logSafe("orders/track/shipmozo", error);
      }
    }
    const liveStatus = String(live.current_status || "").toLowerCase();
    const liveOrderStatus = liveStatus.includes("delivered")
      ? "delivered"
      : liveStatus.includes("rto") || liveStatus.includes("return")
        ? "rto"
        : liveStatus.includes("picked") || liveStatus.includes("transit") || liveStatus.includes("out for delivery")
          ? "shipped"
          : order.order_status;
    const activities = Array.isArray(live.scan_detail) ? live.scan_detail : [];
    const etd = null;
    res.json({
      ok: true,
      found: true,
      order: {
        orderNumber: publicOrderNumber(order),
        order_status: liveOrderStatus,
        payment_status: order.payment_status,
        tracking_number: live.awb_number || order.tracking_number || order.awb,
        awb: live.awb_number || order.awb,
        courier: live.courier || order.courier,
        tracking_url: order.tracking_url,
        live_tracking: live,
        etd,
        activities,
        created_at: order.created_at,
        payment_mode: order.payment_mode || "prepaid",
        advance_paise: order.advance_paise || 0,
        balance_due_paise: order.balance_due_paise || 0,
        confirmation_message: confirmationCopy({
          orderNumber: publicOrderNumber(order),
          paymentMode: order.payment_mode,
          advancePaise: order.advance_paise,
          balanceDuePaise: order.balance_due_paise,
          totalPaise: order.total_paise,
        }),
      },
    });
  } catch (err) {
    logSafe("orders/track", err);
    res.status(500).json({ ok: false, error: "Track lookup failed" });
  }
});

function razorpayCheckoutPayload(order, rzOrder) {
  const orderNumber = publicOrderNumber(order);
  return {
    ok: true,
    id: rzOrder?.id || order.razorpay_order_id,
    amount: rzOrder?.amount ?? (order.payment_mode === "cod_advance" ? order.advance_paise : order.total_paise),
    currency: rzOrder?.currency || order.currency || "INR",
    storeOrderId: order.id,
    orderNumber,
    localOrderId: order.id,
    payment_mode: order.payment_mode || "prepaid",
    advance_paise: order.advance_paise || 0,
    balance_due_paise: order.balance_due_paise || 0,
    total_paise: order.total_paise,
    shipping_charge_paise: order.shipping_charge || 0,
  };
}

app.post("/api/coupons/validate", async (req, res) => {
  try {
    const result = await evaluateCoupon(req.body?.code, req.body?.cartSubtotal);
    if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
  } catch (err) {
    console.error("[coupons/validate]", err instanceof Error ? err.message : err);
    return res.status(500).json({ ok: false, error: "Could not check that coupon" });
  }
});

// --- Razorpay (checkout creates DB order from server prices) ---
app.post("/api/razorpay/order", async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  if (!orderRateLimit(ip)) {
    return res.status(429).json({ ok: false, error: "Too many checkout attempts. Try again in a minute." });
  }
  try {
    const body = req.body ?? {};
    if (body.payment_mode && body.payment_mode !== "prepaid") {
      return res.status(400).json({ ok: false, error: "Only prepaid online payment is available" });
    }
    const requested = "prepaid";
    const idem = String(req.get("Idempotency-Key") || body.idempotency_key || "").trim().slice(0, 80);
    if (idem) {
      const existing = await findByIdempotencyKey(idem);
      if (existing?.razorpay_order_id) {
        return res.json(razorpayCheckoutPayload(existing, null));
      }
    }

    const prepared = await prepareIndiaCheckout(body, requested);
    const { split, totals, contact, shippingChargePaise, orderTotalPaise, discountPaise = 0, couponCode = "" } = prepared;
    const storeOrder = await createCheckoutOrder({
      customer: contact,
      address: contact.address,
      totals: { ...totals, shippingChargePaise, weightGrams: totals.weightGrams },
      payment_method: "razorpay",
      payment: {
        payment_mode: split.payment_mode,
        payment_status: split.payment_status,
        advance_paise: split.advance_paise,
        balance_due_paise: split.balance_due_paise,
        cod_amount_paise: split.cod_amount_paise,
        order_total_paise: orderTotalPaise,
        shipping_charge_paise: shippingChargePaise,
        discount_paise: discountPaise,
        coupon_code: couponCode || null,
        idempotency_key: idem || null,
      },
    });

    const rzp = requireRazorpay();
    const rzOrder = await rzp.orders.create({
      amount: split.charge_paise,
      currency: "INR",
      receipt: `rcpt_${storeOrder.id.slice(0, 8)}_${Date.now()}`.slice(0, 40),
      notes: {
        store_order_id: storeOrder.id,
        order_number: publicOrderNumber(storeOrder),
        payment_mode: split.payment_mode,
        total_paise: String(orderTotalPaise),
        discount_paise: String(discountPaise || 0),
        coupon_code: couponCode || "",
        items: totals.items.map((i) => `${i.slug}x${i.qty}`).join(","),
      },
    });

    const attached = await attachRazorpayOrderId(storeOrder.id, rzOrder.id);

    createOrder({
      gateway: "razorpay",
      orderId: rzOrder.id,
      amount: split.charge_paise,
      currency: "INR",
      status: "created",
      items: totals.items,
    });

    res.json(razorpayCheckoutPayload({ ...storeOrder, ...attached, razorpay_order_id: rzOrder.id }, rzOrder));
  } catch (err) {
    logSafe("razorpay/order", err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({
      ok: false,
      error: err.message || "Failed to create Razorpay order",
    });
  }
});

app.post("/api/razorpay/verify", async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ ok: false, error: "Missing payment fields" });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return res.status(500).json({ ok: false, error: "RAZORPAY_KEY_SECRET missing" });
    }

    const payload = `${razorpay_order_id}|${razorpay_payment_id}`;
    const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");

    const a = Buffer.from(expected);
    const b = Buffer.from(String(razorpay_signature));
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!valid) {
      return res.json({ ok: false });
    }

    const rzp = requireRazorpay();
    const payment = await rzp.payments.fetch(razorpay_payment_id);
    if (!payment || payment.order_id !== razorpay_order_id) {
      return res.json({ ok: false });
    }
    if (!["captured", "authorized"].includes(String(payment.status))) {
      return res.json({ ok: false, error: "Payment is not captured" });
    }

    const result = await markOrderPaidIdempotent({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      amountPaise: Number(payment.amount),
    });
    void emailPaidOrder(result);

    markPaidIdempotent({
      gateway: "razorpay",
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      amount: result.order?.total_paise,
      currency: "INR",
    });

    const settled = result.order;
    const orderNumber = settled ? publicOrderNumber(settled) : null;
    return res.json({
      ok: true,
      storeOrderId: settled?.id ?? null,
      orderNumber,
      alreadyPaid: result.alreadyPaid,
      payment_mode: settled?.payment_mode || "prepaid",
      advance_paise: settled?.advance_paise || 0,
      balance_due_paise: settled?.balance_due_paise || 0,
      total_paise: settled?.total_paise || 0,
      confirmation_message: settled
        ? confirmationCopy({
            orderNumber,
            paymentMode: settled.payment_mode,
            advancePaise: settled.advance_paise,
            balanceDuePaise: settled.balance_due_paise,
            totalPaise: settled.total_paise,
          })
        : null,
    });
  } catch (err) {
    logSafe("razorpay/verify", err);
    return res.status(500).json({ ok: false, error: "Verification failed" });
  }
});

// --- PayPal (kept; amounts from DB catalog) ---
app.post("/api/paypal/order", async (req, res) => {
  try {
    const totals = await computeCartFromDb(req.body ?? {});
    const local = createOrder({
      gateway: "paypal",
      amount: totals.amountUsd,
      currency: "USD",
      status: "created",
      items: totals.items,
    });

    const ppOrder = await createPayPalOrder({
      amountUsd: totals.amountUsd,
      referenceId: local.id,
    });

    updateOrder(local.id, { orderId: ppOrder.id });

    res.json({ id: ppOrder.id });
  } catch (err) {
    logSafe("paypal/order", err);
    const status = err.status || err.response?.status || 500;
    res.status(status).json({
      ok: false,
      error: err.message || "Failed to create PayPal order",
      details: err.response?.data,
    });
  }
});

app.post("/api/paypal/capture/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ ok: false, error: "orderId required" });
    }

    const capture = await capturePayPalOrder(orderId);
    const status = capture.status;
    const unit = capture.purchase_units?.[0];
    const captureId = unit?.payments?.captures?.[0]?.id ?? capture.id;
    const amount = unit?.payments?.captures?.[0]?.amount?.value ?? unit?.amount?.value;

    if (status === "COMPLETED") {
      markPaidIdempotent({
        gateway: "paypal",
        orderId,
        paymentId: captureId,
        amount,
        currency: "USD",
      });
      return res.json({ ok: true, status, capture });
    }

    const local = findByGatewayOrderId("paypal", orderId);
    if (local) updateOrder(local.id, { status: String(status).toLowerCase() });

    return res.status(402).json({
      ok: false,
      status,
      error: "Payment not completed",
      capture,
    });
  } catch (err) {
    logSafe("paypal/capture", err);
    const status = err.status || err.response?.status || 500;
    res.status(status).json({
      ok: false,
      error: err.message || "Failed to capture PayPal order",
      details: err.response?.data,
    });
  }
});

app.use((err, _req, res, _next) => {
  logSafe("unhandled", err);
  res.status(err.status || 500).json({ ok: false, error: err.message || "Server error" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`API listening on port ${PORT}`);
  console.log(`Supabase: ${hasSupabase() ? "connected (service role)" : "local JSON fallback"}`);
  setInterval(() => {
    expireAdvanceOrders().catch((err) => {
      console.error("[cod] expire failed", err?.message || "error");
    });
  }, 60 * 1000);
});
