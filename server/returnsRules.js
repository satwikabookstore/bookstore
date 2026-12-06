export const RETURNABLE_ORDER_STATUSES = new Set(["delivered", "shipped", "in_transit", "out_for_delivery"]);

export function validateReturnQuantities(order, requestedItems) {
  if (!RETURNABLE_ORDER_STATUSES.has(String(order?.order_status))) return { ok: false, error: "This order is not eligible for a return" };
  const sourceItems = order?.order_items || order?.items || [];
  const rows = Array.isArray(requestedItems) ? requestedItems : [];
  if (!rows.length) return { ok: false, error: "At least one return item is required" };
  const validated = rows.map((item) => {
    const source = sourceItems.find((candidate) => String(candidate.id) === String(item.order_item_id));
    const quantity = Math.max(1, Math.round(Number(item.quantity) || 0));
    if (!source || quantity > Number(source.quantity || source.qty || 0)) return null;
    return { order_item_id: source.id, product_id: source.product_id || null, requested_quantity: quantity, approved_quantity: 0 };
  });
  if (validated.some((row) => !row || !row.product_id)) return { ok: false, error: "Return quantity exceeds purchased quantity or product reference is missing" };
  return { ok: true, rows: validated };
}
