import { randomUUID } from "node:crypto";
import { getOrder, updateOrderAdmin } from "./orderStore.js";
import { acceptShipmozo, cancelShipmozo, labelShipmozo, scheduleShipmozo, trackShipmozo } from "./shipmozo.js";
import { cancelWithHistory } from "./returnsStore.js";
import { recordActivity } from "./adminOperationsStore.js";

const MAX_BATCH = 50;
const activeOperations = new Set();
const terminal = new Set(["shipped", "in_transit", "out_for_delivery", "delivered", "rto", "cancelled"]);
const paid = new Set(["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"]);

export const BULK_ACTIONS = ["accept", "pack", "dispatch", "assign_courier", "refresh_tracking", "print_labels", "cancel"];
export function bulkEligibility(order, action) {
  if (!order) return { eligible: false, reason: "Order not found" };
  if (action === "accept" || action === "assign_courier") return paid.has(String(order.payment_status)) && ["new", "pending"].includes(String(order.order_status)) ? { eligible: true } : { eligible: false, reason: "Payment is not confirmed or order is already accepted" };
  if (action === "pack" || action === "dispatch") return order.order_status === "waiting_to_be_packed" && order.shipmozo_order_id ? { eligible: true } : { eligible: false, reason: "Order must be accepted before packing" };
  if (action === "refresh_tracking") return order.awb && !["cancelled"].includes(String(order.order_status)) ? { eligible: true } : { eligible: false, reason: "Tracking AWB is unavailable" };
  if (action === "print_labels") return order.awb ? { eligible: true } : { eligible: false, reason: "Shipping label is unavailable without AWB" };
  if (action === "cancel") return terminal.has(String(order.order_status)) ? { eligible: false, reason: "Shipped, delivered, RTO, or cancelled orders cannot be cancelled" } : { eligible: true };
  return { eligible: false, reason: "Unsupported bulk action" };
}

async function one(order, action, input, adminUserId) {
  const check = bulkEligibility(order, action);
  if (!check.eligible) return { order_id: order?.id || input.order_id, status: "skipped", reason: check.reason };
  if (action === "accept" || action === "assign_courier") {
    const shipment = await acceptShipmozo(order);
    const updated = await updateOrderAdmin(order.id, { ...shipment, accepted_at: new Date().toISOString() });
    return { order_id: order.id, status: "success", order: updated };
  }
  if (action === "pack" || action === "dispatch") {
    const pickup = await scheduleShipmozo(order.shipmozo_order_id);
    const updated = await updateOrderAdmin(order.id, { ...pickup, order_status: "waiting_to_be_picked", pickup_date: input.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10), packed_at: new Date().toISOString() });
    return { order_id: order.id, status: "success", order: updated };
  }
  if (action === "refresh_tracking") {
    const tracking = await trackShipmozo(order.awb);
    const raw = String(tracking.current_status || "").toLowerCase();
    const order_status = raw.includes("delivered") ? "delivered" : raw.includes("rto") || raw.includes("return") ? "rto" : raw.includes("picked") || raw.includes("transit") || raw.includes("out for delivery") ? "shipped" : "waiting_to_be_picked";
    const updated = await updateOrderAdmin(order.id, { order_status });
    return { order_id: order.id, status: "success", order: updated, tracking };
  }
  if (action === "print_labels") return { order_id: order.id, status: "success", label: await labelShipmozo(order.awb) };
  if (action === "cancel") {
    if (order.shipmozo_order_id && order.awb) await cancelShipmozo(order.shipmozo_order_id, order.awb);
    const result = await cancelWithHistory(order.id, input.reason || "Bulk admin cancellation", adminUserId);
    return { order_id: order.id, status: "success", order: await getOrder(order.id), result };
  }
  return { order_id: order.id, status: "skipped", reason: "Unsupported bulk action" };
}

export async function processBulkOrders({ orderIds, action, pickup_date, reason, operation_ref, adminUserId }) {
  const ids = [...new Set((Array.isArray(orderIds) ? orderIds : []).map(String).filter(Boolean))];
  if (!ids.length || ids.length > MAX_BATCH) throw Object.assign(new Error(`Select between 1 and ${MAX_BATCH} orders`), { status: 400 });
  if (!BULK_ACTIONS.includes(action)) throw Object.assign(new Error("Unsupported bulk action"), { status: 400 });
  const ref = String(operation_ref || randomUUID());
  if (activeOperations.has(ref)) throw Object.assign(new Error("This bulk operation is already being processed"), { status: 409 });
  activeOperations.add(ref);
  const results = [];
  try {
    for (let index = 0; index < ids.length; index += 2) {
      const chunk = ids.slice(index, index + 2);
      const settled = await Promise.allSettled(chunk.map(async (id) => { const order = await getOrder(id); return one(order, action, { pickup_date, reason, order_id: id }, adminUserId); }));
      for (const item of settled) results.push(item.status === "fulfilled" ? item.value : { order_id: chunk[settled.indexOf(item)], status: "failed", reason: String(item.reason?.message || "Operation failed").slice(0, 240) });
    }
    const summary = { success: results.filter((r) => r.status === "success").length, failed: results.filter((r) => r.status === "failed").length, skipped: results.filter((r) => r.status === "skipped").length };
    await recordActivity({ admin_user_id: adminUserId, action: `orders.bulk.${action}`, entity_type: "order_batch", entity_id: ref, correlation_ref: ref, reason: action === "cancel" ? reason || "Bulk admin cancellation" : null, updated_value: { order_ids: ids, results: results.map(({ order, ...row }) => row), summary } });
    return { operation_ref: ref, action, results, summary };
  } finally { activeOperations.delete(ref); }
}
