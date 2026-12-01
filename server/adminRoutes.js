import { Router } from "express";
import multer from "multer";
import { requireAdmin } from "./adminAuth.js";
import {
  createProduct,
  deleteProduct,
  listProducts,
  updateProduct,
} from "./productStore.js";
import { markCodRemitted, refundCodAdvance } from "./codActions.js";
import { dashboardStats, getOrder, listOrders, updateOrderAdmin } from "./orderStore.js";
import { getSettings, updateSettings } from "./settingsStore.js";
import {
  createReview,
  deleteReview,
  listAllReviews,
  updateReview,
} from "./reviewStore.js";
import { getServiceClient, hasSupabase } from "./supabase.js";
import { createCoupon, listCoupons } from "./coupons.js";
import { createCategory, deleteCategory, listCategories, updateCategory } from "./categoryStore.js";
import { acceptShipmozo, cancelShipmozo, labelShipmozo, scheduleShipmozo, trackShipmozo } from "./shipmozo.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_REVIEWS_DIR = path.join(__dirname, "..", "public", "reviews");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get("/me", (req, res) => {
  res.json({ ok: true, admin: req.admin });
});

adminRouter.get("/settings", async (_req, res) => {
  try {
    const settings = await getSettings();
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.put("/settings", async (req, res) => {
  try {
    const settings = await updateSettings(req.body ?? {});
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/stats", async (_req, res) => {
  try {
    const stats = await dashboardStats();
    res.json({ ok: true, ...stats });
  } catch (err) {
    console.error("[admin/stats]", err);
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/coupons", async (_req, res) => {
  try {
    const coupons = await listCoupons();
    res.json({ ok: true, coupons });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/coupons", async (req, res) => {
  try {
    const coupon = await createCoupon(req.body ?? {});
    res.status(201).json({ ok: true, coupon });
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/products", async (_req, res) => {
  try {
    const products = await listProducts({ includeInactive: true });
    res.json({ ok: true, products });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/categories", async (_req, res) => {
  try {
    const categories = await listCategories({ includeInactive: true });
    res.json({ ok: true, categories });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/categories", async (req, res) => {
  try {
    const category = await createCategory(req.body ?? {});
    res.status(201).json({ ok: true, category });
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

adminRouter.patch("/categories/:id", async (req, res) => {
  try {
    const category = await updateCategory(req.params.id, req.body ?? {});
    res.json({ ok: true, category });
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

adminRouter.delete("/categories/:id", async (req, res) => {
  try {
    const result = await deleteCategory(req.params.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/products", async (req, res) => {
  try {
    const product = await createProduct(req.body ?? {});
    res.status(201).json({ ok: true, product });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.patch("/products/:id", async (req, res) => {
  try {
    const product = await updateProduct(req.params.id, req.body ?? {});
    res.json({ ok: true, product });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.delete("/products/:id", async (req, res) => {
  try {
    const result = await deleteProduct(req.params.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/products/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: "file is required" });
    }
    if (!req.file.mimetype.startsWith("image/")) {
      return res.status(400).json({ ok: false, error: "Only image uploads are allowed" });
    }

    if (!hasSupabase()) {
      // Local fallback: data URL (fine for demo; prefer Supabase Storage in prod)
      const b64 = req.file.buffer.toString("base64");
      const url = `data:${req.file.mimetype};base64,${b64}`;
      return res.json({ ok: true, url });
    }

    const sb = getServiceClient();
    const ext = (req.file.originalname.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext || "jpg"}`;
    const { error } = await sb.storage.from("product-images").upload(path, req.file.buffer, {
      contentType: req.file.mimetype,
      upsert: false,
    });
    if (error) {
      return res.status(400).json({ ok: false, error: error.message });
    }
    const { data } = sb.storage.from("product-images").getPublicUrl(path);
    return res.json({ ok: true, url: data.publicUrl });
  } catch (err) {
    console.error("[admin/upload]", err);
    res.status(500).json({ ok: false, error: err.message || "Upload failed" });
  }
});

adminRouter.get("/orders", async (req, res) => {
  try {
    const orders = await listOrders({
      status: req.query.status || undefined,
      paymentStatus: req.query.payment_status || undefined,
      q: req.query.q || undefined,
      from: req.query.from || undefined,
      to: req.query.to || undefined,
    });
    res.json({ ok: true, orders });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/orders/export.csv", async (req, res) => {
  try {
    const orders = await listOrders({
      status: req.query.status || undefined,
      paymentStatus: req.query.payment_status || undefined,
      q: req.query.q || undefined,
      from: req.query.from || undefined,
      to: req.query.to || undefined,
    });

    const header = [
      "id",
      "created_at",
      "customer_name",
      "phone",
      "email",
      "total_paise",
      "currency",
      "payment_status",
      "payment_mode",
      "advance_paise",
      "balance_due_paise",
      "cod_amount_paise",
      "cod_status",
      "order_status",
      "razorpay_order_id",
      "razorpay_payment_id",
      "tracking_number",
      "courier",
    ];

    const esc = (v) => {
      const s = v == null ? "" : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [header.join(",")];
    for (const o of orders) {
      lines.push(
        [
          o.id,
          o.created_at,
          o.customer_name,
          o.phone,
          o.email,
          o.total_paise,
          o.currency,
          o.payment_status,
          o.payment_mode,
          o.advance_paise,
          o.balance_due_paise,
          o.cod_amount_paise,
          o.cod_status,
          o.order_status,
          o.razorpay_order_id,
          o.razorpay_payment_id,
          o.tracking_number,
          o.courier,
        ]
          .map(esc)
          .join(","),
      );
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="orders.csv"');
    res.send(lines.join("\n"));
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.get("/orders/:id", async (req, res) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ ok: false, error: "Order not found" });
    res.json({ ok: true, order });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.patch("/orders/:id", async (req, res) => {
  try {
    const order = await updateOrderAdmin(req.params.id, req.body ?? {});
    res.json({ ok: true, order });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/orders/:id/cod-remit", async (req, res) => {
  try {
    const result = await markCodRemitted(req.params.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message || "Could not record remittance" });
  }
});

adminRouter.post("/orders/:id/refund-advance", async (req, res) => {
  try {
    const result = await refundCodAdvance(req.params.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error("[admin/refund-advance]", err?.error?.description || err?.message || "failed");
    const message = err?.error?.description || err.message || "Refund failed";
    res.status(err.status || err.statusCode || 500).json({ ok: false, error: message });
  }
});

adminRouter.post("/orders/:id/accept", async (req, res) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ ok: false, error: "Order not found" });
    if (!["paid", "advance_paid", "cod_collected_pending_remittance"].includes(order.payment_status)) {
      return res.status(400).json({ ok: false, error: "Payment must be confirmed before accepting" });
    }
    if (order.shipmozo_order_id || order.awb || order.order_status === "waiting_to_be_packed") {
      return res.json({ ok: true, order, alreadyAccepted: true });
    }
    const shipment = await acceptShipmozo(order);
    const updated = await updateOrderAdmin(req.params.id, { ...shipment, accepted_at: new Date().toISOString() });
    return res.json({ ok: true, order: updated });
  } catch (err) {
    console.error("[admin/orders/accept]", err.message || err);
    return res.status(err.status || 502).json({ ok: false, error: err.message || "Could not accept order" });
  }
});

adminRouter.post("/orders/:id/cancel", async (req, res) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ ok: false, error: "Order not found" });
    if (["shipped", "in_transit", "out_for_delivery", "delivered", "rto"].includes(order.order_status)) {
      return res.status(400).json({ ok: false, error: "Shipped or delivered orders cannot be cancelled here" });
    }
    if (order.shipmozo_order_id && order.awb) {
      await cancelShipmozo(order.shipmozo_order_id, order.awb);
    }
    const updated = await updateOrderAdmin(req.params.id, { order_status: "cancelled" });
    return res.json({ ok: true, order: updated });
  } catch (err) {
    return res.status(err.status || 400).json({ ok: false, error: err.message || "Could not cancel order" });
  }
});

async function packOrder(req, res) {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ ok: false, error: "Order not found" });
    if (order.order_status !== "waiting_to_be_packed") return res.status(400).json({ ok: false, error: "Accept the order before packing" });
    const pickup = await scheduleShipmozo(order.shipmozo_order_id);
    const updated = await updateOrderAdmin(req.params.id, { ...pickup, order_status: "waiting_to_be_picked", pickup_date: req.body?.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10), packed_at: new Date().toISOString() });
    return res.json({ ok: true, order: updated });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || "Could not pack order" });
  }
}

adminRouter.post("/orders/:id/pack", packOrder);
adminRouter.post("/orders/:id/schedule", packOrder);

adminRouter.get("/orders/:id/label", async (req, res) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order?.awb) return res.status(400).json({ ok: false, error: "An AWB is required before printing the label" });
    return res.json({ ok: true, label: await labelShipmozo(order.awb) });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || "Could not load label" });
  }
});

adminRouter.post("/orders/:id/track", async (req, res) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order?.awb) return res.status(400).json({ ok: false, error: "An AWB is required before tracking" });
    const tracking = await trackShipmozo(order.awb);
    const raw = String(tracking.current_status || "").toLowerCase();
    const order_status = raw.includes("delivered") ? "delivered" : raw.includes("rto") || raw.includes("return") ? "rto" : raw.includes("picked") || raw.includes("transit") || raw.includes("out for delivery") ? "shipped" : "waiting_to_be_picked";
    const updated = await updateOrderAdmin(req.params.id, { order_status });
    return res.json({ ok: true, tracking, order: updated });
  } catch (err) {
    return res.status(err.status || 502).json({ ok: false, error: err.message || "Could not sync courier status" });
  }
});

adminRouter.post("/orders/:id/ship", async (req, res) => {
  res.status(400).json({ ok: false, error: "Use Accept order, then Pack or Pack & schedule." });
});

// --- Reviews ---
adminRouter.get("/reviews", async (_req, res) => {
  try {
    const reviews = await listAllReviews();
    res.json({ ok: true, reviews });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/reviews", async (req, res) => {
  try {
    const review = await createReview(req.body ?? {});
    res.status(201).json({ ok: true, review });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.patch("/reviews/:id", async (req, res) => {
  try {
    const review = await updateReview(req.params.id, req.body ?? {});
    res.json({ ok: true, review });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.delete("/reviews/:id", async (req, res) => {
  try {
    const result = await deleteReview(req.params.id);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

adminRouter.post("/reviews/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: "file is required" });
    if (!req.file.mimetype.startsWith("image/")) {
      return res.status(400).json({ ok: false, error: "Only image uploads are allowed" });
    }

    if (!hasSupabase()) {
      if (!fs.existsSync(PUBLIC_REVIEWS_DIR)) fs.mkdirSync(PUBLIC_REVIEWS_DIR, { recursive: true });
      const ext = (req.file.originalname.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const name = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext || "jpg"}`;
      fs.writeFileSync(path.join(PUBLIC_REVIEWS_DIR, name), req.file.buffer);
      return res.json({ ok: true, url: `/reviews/${name}` });
    }

    const sb = getServiceClient();
    const ext = (req.file.originalname.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const storagePath = `reviews/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext || "jpg"}`;
    const { error } = await sb.storage.from("review-images").upload(storagePath, req.file.buffer, {
      contentType: req.file.mimetype,
      upsert: false,
    });
    if (error) return res.status(400).json({ ok: false, error: error.message });
    const { data } = sb.storage.from("review-images").getPublicUrl(storagePath);
    return res.json({ ok: true, url: data.publicUrl });
  } catch (err) {
    console.error("[admin/reviews/upload]", err);
    res.status(500).json({ ok: false, error: err.message || "Upload failed" });
  }
});
