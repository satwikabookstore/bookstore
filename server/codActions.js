import Razorpay from "razorpay";
import { getOrder, updateOrderAdmin } from "./orderStore.js";

function razorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) {
    throw Object.assign(new Error("Razorpay keys not configured"), { status: 500 });
  }
  return new Razorpay({ key_id, key_secret });
}

export async function markCodRemitted(orderId) {
  const order = await getOrder(orderId);
  if (!order) throw Object.assign(new Error("Order not found"), { status: 404 });
  if (order.payment_mode !== "cod_advance") {
    throw Object.assign(new Error("This is not a Cash on Delivery order"), { status: 400 });
  }
  if (order.payment_status === "cod_remitted" || order.cod_status === "remitted") {
    return { order, already: true };
  }
  if (order.payment_status !== "cod_collected_pending_remittance") {
    throw Object.assign(
      new Error("Mark COD remitted only after delivery is recorded"),
      { status: 400 },
    );
  }
  const updated = await updateOrderAdmin(order.id, {
    payment_status: "cod_remitted",
    cod_status: "remitted",
    cod_remitted_at: new Date().toISOString(),
  });
  return { order: updated, already: false };
}

/** Refunds only the advance, and only when the policy has marked it refundable. */
export async function refundCodAdvance(orderId) {
  const order = await getOrder(orderId);
  if (!order) throw Object.assign(new Error("Order not found"), { status: 404 });
  if (order.payment_mode !== "cod_advance") {
    throw Object.assign(new Error("This is not a Cash on Delivery order"), { status: 400 });
  }
  if (order.advance_refund_status === "refunded") return { order, already: true };
  if (order.advance_refund_status !== "refundable") {
    throw Object.assign(new Error("The advance is not refundable under the current policy"), { status: 400 });
  }
  if (!order.razorpay_payment_id) {
    throw Object.assign(new Error("No Razorpay payment is stored for this advance"), { status: 400 });
  }
  const amount = Math.round(Number(order.advance_paise) || 0);
  if (amount <= 0) {
    throw Object.assign(new Error("Advance amount is missing"), { status: 400 });
  }

  const rzp = razorpay();
  await rzp.payments.refund(order.razorpay_payment_id, { amount });
  const updated = await updateOrderAdmin(order.id, { advance_refund_status: "refunded" });
  return { order: updated, already: false };
}
