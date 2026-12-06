import { getServiceClient, hasSupabase } from "./supabase.js";
import { getOrder } from "./orderStore.js";

export async function recordRefund(input, adminUserId) {
  if (!hasSupabase()) throw Object.assign(new Error("Refund records require Supabase"), { status: 503 });
  const sb = getServiceClient(); const order = await getOrder(String(input.order_id || ""));
  if (!order) throw Object.assign(new Error("Order not found"), { status: 404 });
  if (!['paid', 'advance_paid', 'cod_collected_pending_remittance', 'cod_remitted'].includes(String(order.payment_status))) throw Object.assign(new Error("No captured payment is eligible for refund"), { status: 400 });
  const amount = Math.round(Number(input.amount_paise) || 0); if (amount <= 0) throw Object.assign(new Error("Refund amount must be positive"), { status: 400 });
  const { data: existing } = await sb.from("financial_refunds").select("amount_paise").eq("order_id", order.id).neq("status", "rejected"); const refunded = (existing || []).reduce((sum, row) => sum + Number(row.amount_paise || 0), 0);
  if (refunded + amount > Number(order.total_paise || 0)) throw Object.assign(new Error("Cumulative refunds cannot exceed captured order amount"), { status: 400 });
  const ref = String(input.refund_ref || `REF-${Date.now()}`); const status = String(input.status || "pending_provider"); const provider = order.payment_mode === "cod_advance" ? "manual_cod" : "razorpay";
  const { data, error } = await sb.from("financial_refunds").insert({ refund_ref: ref, order_id: order.id, payment_reference: order.razorpay_payment_id || null, amount_paise: amount, reason: String(input.reason || "Approved return"), status, provider, idempotency_ref: input.idempotency_ref || `refund-${order.id}-${ref}`, admin_user_id: adminUserId || null }).select("*").single(); if (error) { if (/duplicate|unique/i.test(error.message)) return { duplicate: true }; throw Object.assign(new Error(error.message), { status: 400 }); }
  const history = await sb.from("refund_status_history").insert({ refund_id: data.id, to_status: status, note: "Refund record created; provider action not initiated", admin_user_id: adminUserId || null });
  if (history.error) throw Object.assign(new Error(history.error.message), { status: 400 });
  const ledger = await sb.from("financial_transactions").insert({ transaction_ref: `REFUND-${ref}`, order_id: order.id, transaction_type: "refund", amount_paise: amount, currency: "INR", entry_side: "debit", provider, provider_reference: order.razorpay_payment_id || null, status: "recorded", source: "return_refund", idempotency_ref: `refund-ledger-${ref}`, reason: String(input.reason || "Approved return"), admin_user_id: adminUserId || null });
  if (ledger.error && !/duplicate|unique/i.test(ledger.error.message)) throw Object.assign(new Error(ledger.error.message), { status: 400 });
  return { refund: data, duplicate: false, provider_action_required: true, provider_action: provider === "manual_cod" ? "manual_cod_reconciliation" : "verified_razorpay_refund_required" };
}
