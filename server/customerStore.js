import { getServiceClient, hasSupabase } from "./supabase.js";

const PAID = new Set(["paid", "advance_paid", "cod_collected_pending_remittance", "cod_remitted"]);
const CONFIRMED = new Set(["delivered"]);
const keyFor = (order) => order.customer_id ? `user:${order.customer_id}` : (order.email && order.phone ? `guest:${String(order.email).trim().toLowerCase()}|${String(order.phone).replace(/\D/g, "")}` : `guest-order:${order.id}`);
const spendable = (o) => PAID.has(String(o.payment_status)) && String(o.order_status) !== "cancelled";
function buildRows(orders, config = {}) {
  const map = new Map();
  for (const order of orders) {
    const key = keyFor(order); const row = map.get(key) || { customer_key: key, customer_id: order.customer_id || null, name: order.customer_name || "Guest customer", email: order.email || null, phone: order.phone || null, registration_date: null, first_order_date: null, last_order_date: null, total_orders: 0, completed_orders: 0, cancelled_orders: 0, total_spending_paise: 0, return_count: 0, orders: [] };
    row.total_orders += 1; row.cancelled_orders += order.order_status === "cancelled" ? 1 : 0; row.completed_orders += CONFIRMED.has(String(order.order_status)) ? 1 : 0; row.total_spending_paise += spendable(order) ? Number(order.total_paise || 0) : 0; row.first_order_date = !row.first_order_date || String(order.created_at) < row.first_order_date ? order.created_at : row.first_order_date; row.last_order_date = !row.last_order_date || String(order.created_at) > row.last_order_date ? order.created_at : row.last_order_date; row.orders.push(order); map.set(key, row);
  }
  return [...map.values()].map((r) => ({ ...r, average_order_value_paise: r.total_orders ? Math.round(r.total_spending_paise / r.total_orders) : 0, segment: r.total_orders === 1 ? "new" : r.total_orders >= Number(config.repeat_order_threshold || 2) ? (r.total_spending_paise >= Number(config.high_value_paise || 1000000) ? "high_value" : "repeat") : "new" }));
}
async function db() { if (!hasSupabase()) throw Object.assign(new Error("Customer management requires Supabase"), { status: 503 }); return getServiceClient(); }
async function source() { const sb = await db(); const [orders, config] = await Promise.all([sb.from("orders").select("*,order_items(*)").order("created_at", { ascending: true }), sb.from("customer_segment_config").select("*").eq("id", true).maybeSingle()]); if (orders.error) throw Object.assign(new Error(orders.error.message), { status: 500 }); return { sb, orders: orders.data || [], config: config.data || {} }; }
export async function listCustomers(query = {}) { const { orders, config } = await source(); let rows = buildRows(orders, config); const search = String(query.search || "").trim().toLowerCase(); if (search) rows = rows.filter((r) => [r.name, r.email, r.phone, r.customer_key].some((v) => String(v || "").toLowerCase().includes(search))); if (query.segment) rows = rows.filter((r) => r.segment === query.segment); if (query.min_spend) rows = rows.filter((r) => r.total_spending_paise >= Number(query.min_spend)); if (query.max_spend) rows = rows.filter((r) => r.total_spending_paise <= Number(query.max_spend)); const sort = String(query.sort || "last_order_date"); rows.sort((a, b) => String(b[sort] ?? "").localeCompare(String(a[sort] ?? ""), undefined, { numeric: true })); const page = Math.max(1, Number(query.page || 1)); const pageSize = Math.min(100, Math.max(10, Number(query.page_size || 25))); return { customers: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, page_size: pageSize }; }
export async function customerOverview() { const { orders, config } = await source(); const rows = buildRows(orders, config); const completed = orders.filter((o) => CONFIRMED.has(String(o.order_status))); const spending = rows.reduce((s, r) => s + r.total_spending_paise, 0); const byMonth = new Map(); for (const o of orders.filter(spendable)) { const month = String(o.created_at || "").slice(0, 7); byMonth.set(month, (byMonth.get(month) || 0) + 1); } return { metrics: { identifiable_customers: rows.length, new_customers: rows.filter((r) => r.total_orders === 1).length, repeat_customers: rows.filter((r) => r.total_orders >= Number(config.repeat_order_threshold || 2)).length, completed_orders: completed.length, cancelled_orders: orders.filter((o) => o.order_status === "cancelled").length, average_customer_order_value_paise: rows.length ? Math.round(spending / Math.max(1, orders.filter(spendable).length)) : 0, average_customer_spending_paise: rows.length ? Math.round(spending / rows.length) : 0, repeat_purchase_rate: rows.length ? rows.filter((r) => r.total_orders >= 2).length / rows.length : 0, lifetime_spending_paise: spending }, acquisition_trend: [...byMonth.entries()].map(([month, count]) => ({ month, count })) }; }
export async function getCustomer(customerKey) {
  const result = await listCustomers({ search: customerKey, page_size: 100 });
  const customer = result.customers.find((r) => r.customer_key === customerKey);
  if (!customer) throw Object.assign(new Error("Customer not found"), { status: 404 });
  const sb = await db();
  const orderIds = customer.orders.map((order) => order.id);
  const [notes, returns, refunds, exceptions, usage] = await Promise.all([
    sb.from("customer_admin_notes").select("*").eq("customer_key", customerKey).order("created_at", { ascending: false }),
    orderIds.length ? sb.from("return_requests").select("*,return_items(*)").in("order_id", orderIds).order("requested_at", { ascending: false }) : { data: [], error: null },
    orderIds.length ? sb.from("financial_refunds").select("*").in("order_id", orderIds).order("requested_at", { ascending: false }) : { data: [], error: null },
    orderIds.length ? sb.from("delivery_exceptions").select("*").in("order_id", orderIds).order("created_at", { ascending: false }) : { data: [], error: null },
    orderIds.length ? sb.from("coupon_usage").select("*").in("order_id", orderIds).order("created_at", { ascending: false }) : { data: [], error: null },
  ]);
  const optional = (query) => query?.error && !/relation|schema cache|does not exist/i.test(query.error.message || "") ? [{ error: query.error.message }] : (query?.data || []);
  return { customer, notes: notes.data || [], returns: optional(returns), refunds: optional(refunds), exceptions: optional(exceptions), coupon_usage: optional(usage) };
}
export async function addCustomerNote(customerKey, note, adminUserId) { const sb = await db(); const text = String(note || "").trim(); if (!text) throw Object.assign(new Error("Note is required"), { status: 400 }); const { data, error } = await sb.from("customer_admin_notes").insert({ customer_key: customerKey, note: text, admin_user_id: adminUserId || null }).select("*").single(); if (error) throw Object.assign(new Error(error.message), { status: 400 }); return data; }
