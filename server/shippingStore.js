import { listOrders } from "./orderStore.js";

const active = new Set(["waiting_to_be_packed", "packed", "waiting_to_be_picked", "picked", "shipped", "in_transit", "out_for_delivery"]);
const exceptions = new Set(["cancelled", "rto"]);
function shipmentStatus(order) {
  if (exceptions.has(String(order.order_status))) return "exception";
  if (String(order.order_status) === "delivered") return "delivered";
  if (String(order.order_status) === "out_for_delivery") return "out_for_delivery";
  if (["picked", "shipped", "in_transit"].includes(String(order.order_status))) return "in_transit";
  if (["waiting_to_be_picked", "packed"].includes(String(order.order_status))) return "pickup_pending";
  if (String(order.order_status) === "waiting_to_be_packed") return "ready_to_dispatch";
  return "unassigned";
}
export async function shippingWorkspace(query = {}) {
  const all = await listOrders({ q: query.q, from: query.from, to: query.to, paymentStatus: query.payment_status });
  const shipments = all.filter((o) => o.shipmozo_order_id || o.awb || o.tracking_number || active.has(String(o.order_status)) || String(o.order_status) === "delivered");
  const filtered = query.status ? shipments.filter((o) => shipmentStatus(o) === query.status) : shipments;
  const courierFiltered = query.courier ? filtered.filter((o) => String(o.courier || "") === query.courier) : filtered;
  const page = Math.max(1, Number(query.page) || 1); const pageSize = Math.min(100, Math.max(10, Number(query.page_size) || 25));
  const rows = courierFiltered.slice((page - 1) * pageSize, page * pageSize);
  const counts = { total: shipments.length, ready_to_dispatch: shipments.filter((o) => shipmentStatus(o) === "ready_to_dispatch").length, pickup_pending: shipments.filter((o) => shipmentStatus(o) === "pickup_pending").length, picked_up: shipments.filter((o) => ["picked", "in_transit", "out_for_delivery"].includes(String(o.order_status))).length, in_transit: shipments.filter((o) => shipmentStatus(o) === "in_transit").length, out_for_delivery: shipments.filter((o) => shipmentStatus(o) === "out_for_delivery").length, delivered: shipments.filter((o) => shipmentStatus(o) === "delivered").length, exceptions: shipments.filter((o) => shipmentStatus(o) === "exception").length, rto: shipments.filter((o) => String(o.order_status) === "rto").length };
  const costs = shipments.map((o) => Number(o.courier_cost)).filter(Number.isFinite);
  return { shipments: rows.map((o) => ({ ...o, normalized_shipping_status: shipmentStatus(o) })), total: courierFiltered.length, page, page_size: pageSize, counts, shipping_expense: costs.reduce((a, b) => a + b, 0), average_shipping_cost: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null, couriers: [...new Set(shipments.map((o) => o.courier).filter(Boolean))] };
}
