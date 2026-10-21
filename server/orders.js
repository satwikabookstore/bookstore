import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.join(__dirname, "data", "orders.json");

function ensureStore() {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) fs.writeFileSync(STORE_PATH, "[]", "utf8");
}

function readAll() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(orders) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(orders, null, 2), "utf8");
}

/**
 * Simple JSON order store (swap for Supabase later).
 * Shape: { id, gateway, orderId, paymentId, amount, currency, status, items?, createdAt, updatedAt }
 */
export function createOrder(partial) {
  const orders = readAll();
  const now = new Date().toISOString();
  const order = {
    id: randomUUID(),
    gateway: partial.gateway,
    orderId: partial.orderId ?? null,
    paymentId: partial.paymentId ?? null,
    amount: partial.amount,
    currency: partial.currency,
    status: partial.status ?? "created",
    items: partial.items ?? [],
    createdAt: now,
    updatedAt: now,
  };
  orders.push(order);
  writeAll(orders);
  return order;
}

export function findByGatewayOrderId(gateway, orderId) {
  return readAll().find((o) => o.gateway === gateway && o.orderId === orderId) ?? null;
}

export function findByPaymentId(gateway, paymentId) {
  return readAll().find((o) => o.gateway === gateway && o.paymentId === paymentId) ?? null;
}

export function updateOrder(id, patch) {
  const orders = readAll();
  const idx = orders.findIndex((o) => o.id === id);
  if (idx === -1) return null;
  orders[idx] = { ...orders[idx], ...patch, updatedAt: new Date().toISOString() };
  writeAll(orders);
  return orders[idx];
}

/** Idempotent mark-paid by gateway payment id (or order id fallback). */
export function markPaidIdempotent({ gateway, orderId, paymentId, amount, currency }) {
  if (paymentId) {
    const existing = findByPaymentId(gateway, paymentId);
    if (existing?.status === "paid") return { order: existing, alreadyPaid: true };
  }

  let row = orderId ? findByGatewayOrderId(gateway, orderId) : null;
  if (!row && paymentId) {
    row = createOrder({
      gateway,
      orderId,
      paymentId,
      amount,
      currency,
      status: "paid",
    });
    return { order: row, alreadyPaid: false };
  }

  if (!row) {
    row = createOrder({
      gateway,
      orderId,
      paymentId,
      amount,
      currency,
      status: "paid",
    });
    return { order: row, alreadyPaid: false };
  }

  if (row.status === "paid") return { order: row, alreadyPaid: true };

  const updated = updateOrder(row.id, {
    paymentId: paymentId ?? row.paymentId,
    status: "paid",
    amount: amount ?? row.amount,
    currency: currency ?? row.currency,
  });
  return { order: updated, alreadyPaid: false };
}

export function listOrders() {
  return readAll();
}
