import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { codConfirmationText } from "@/lib/cod-copy";
import {
  downloadOrdersCsv,
  acceptAdminOrder,
  cancelAdminOrder,
  fetchAdminLabel,
  packAdminOrder,
  scheduleAdminPickup,
  syncAdminCourierStatus,
  fetchAdminOrders,
  fetchAdminShipments,
  fetchAdminCourierQuote,
  bulkAdminOrders,
  refundCodAdvance,
  remitCodOrder,
  updateAdminOrder,
} from "@/lib/admin-api";

export const Route = createFileRoute("/admin/orders")({
  validateSearch: (search: Record<string, unknown>) => ({
    view: search.view === "prospects" ? "prospects" : undefined,
  }),
  head: () => ({
    meta: [{ title: "Orders — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminOrders,
});

type OrderRow = {
  id: string;
  order_number?: string | null;
  customer_name: string;
  phone: string;
  email: string;
  address: Record<string, string>;
  total_paise: number;
  currency: string;
  payment_status: string;
  order_status: string;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  payment_method?: string | null;
  payment_mode?: string | null;
  advance_paise?: number | null;
  balance_due_paise?: number | null;
  cod_amount_paise?: number | null;
  cod_status?: string | null;
  advance_refund_status?: string | null;
  cod_remitted_at?: string | null;
  tracking_number?: string | null;
  courier?: string | null;
  awb?: string | null;
  tracking_url?: string | null;
  label_url?: string | null;
  shipping_charge?: number | null;
  weight_grams?: number | null;
  courier_id?: number | null;
  courier_cost?: number | null;
  pickup_date?: string | null;
  accepted_at?: string | null;
  packed_at?: string | null;
  created_at: string;
  order_items?: Array<{
    id: string;
    name_snapshot: string;
    price_paise_snapshot: number;
    quantity: number;
    weight_grams?: number;
    length?: number;
    breadth?: number;
    height?: number;
    products?: { weight_grams?: number; length?: number; breadth?: number; height?: number };
  }>;
  items?: Array<{
    name_snapshot: string;
    price_paise_snapshot: number;
    quantity: number;
  }>;
};

type CourierQuote = {
  pickup_pincode: string;
  delivery_pincode: string;
  dimensions: { weight_grams: number; length: number; width: number; height: number };
  couriers: Array<{ courier_id: number; courier_name: string; cost: number; [key: string]: unknown }>;
};

type TrackingSnapshot = {
  courier?: string | null;
  awb_number?: string | null;
  current_status?: string | null;
  expected_delivery_date?: string | null;
  status_time?: string | null;
  scan_detail?: Array<Record<string, unknown>> | null;
  [key: string]: unknown;
};

const ORDER_STATUSES = [
  "pending",
  "new",
  "waiting_to_be_packed",
  "packed",
  "waiting_to_be_picked",
  "picked",
  "shipped",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "rto",
  "cancelled",
] as const;

/** Same number the customer sees on their confirmation and on the track page. */
function orderNumberOf(o: { id: string; order_number?: string | null; address?: { order_number?: string } | null }) {
  const n = o.order_number || o.address?.order_number;
  return String(n || `SN-${o.id.replace(/-/g, "").slice(0, 6)}`).toUpperCase();
}

/** Statuses where no money has been confirmed. Everything else counts as paid. */
const UNPAID_STATUSES = ["pending", "advance_pending", "failed", "expired"];

const WORKFLOW_TABS = [
  { id: "pending", label: "Pending" },
  { id: "waiting_to_be_packed", label: "Waiting to be packed" },
  { id: "waiting_to_be_picked", label: "Waiting to be picked" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "exceptions", label: "Exceptions" },
] as const;

type WorkflowTab = (typeof WORKFLOW_TABS)[number]["id"];

function workflowTabOf(o: { payment_status: string; order_status: string }): WorkflowTab {
  if (["new", "pending"].includes(o.order_status)) return "pending";
  if (o.order_status === "waiting_to_be_packed") return "waiting_to_be_packed";
  if (["packed", "waiting_to_be_picked", "picked"].includes(o.order_status)) return "waiting_to_be_picked";
  if (["shipped", "in_transit", "out_for_delivery"].includes(o.order_status)) return "shipped";
  if (o.order_status === "delivered") return "delivered";
  return "exceptions";
}

function statusBadgeClass(status: string) {
  switch (status) {
    case "delivered":
      return "bg-emerald-100 text-emerald-900";
    case "out_for_delivery":
    case "in_transit":
    case "shipped":
      return "bg-amber-100 text-amber-900";
    case "rto":
    case "cancelled":
      return "bg-red-100 text-red-900";
    default:
      return "bg-secondary text-foreground";
  }
}

function trackingJourney(snapshot: TrackingSnapshot | null) {
  const scans = snapshot?.scan_detail;
  return Array.isArray(scans) ? scans : [];
}

function scanText(scan: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (scan[key] != null && String(scan[key]).trim()) return String(scan[key]);
  }
  return "—";
}

function AdminOrders() {
  const { view } = Route.useSearch();
  const isProspects = view === "prospects";
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<WorkflowTab>("pending");
  const [pickupDate, setPickupDate] = useState("");
  const [tracking, setTracking] = useState<TrackingSnapshot | null>(null);
  const [labelPreview, setLabelPreview] = useState("");
  const [labelLoading, setLabelLoading] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [assigningCourierId, setAssigningCourierId] = useState<number | null>(null);
  const [courierQuote, setCourierQuote] = useState<CourierQuote | null>(null);
  const [courierQuoteLoading, setCourierQuoteLoading] = useState(false);
  const [expectedCouriers, setExpectedCouriers] = useState<Record<string, { id: number; name: string; cost: number; weight: number }>>({});
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState("");
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ success: number; failed: number; skipped: number; results?: Array<{ order_id: string; status: string; reason?: string }> } | null>(null);
  const pageSize = 25;

  const filters = useMemo(
    () => ({
      q: q || undefined,
      status: status || undefined,
      from: from ? new Date(from).toISOString() : undefined,
      to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
      page: String(page), page_size: String(pageSize),
      workflow: isProspects ? undefined : tab,
      payment_group: isProspects || tab === "pending" ? (isProspects ? "prospects" : "paid") : undefined,
    }),
    [q, status, from, to, page, isProspects, tab],
  );

  const filteredVisibleOrders = orders;
  const pageCount = Math.max(1, Math.ceil(totalOrders / pageSize));
  const visibleOrders = orders;
  const pageIds = visibleOrders.map((order) => order.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id));

  const load = async () => {
    setLoading(true);
    try {
      if (!isProspects && tab === "waiting_to_be_picked") {
        const data = await fetchAdminShipments({ q: q || undefined, status: "pickup_pending", page: String(page), page_size: String(pageSize) });
        setOrders((data.shipments || []) as OrderRow[]);
        setTotalOrders(Number(data.total || (data.shipments || []).length));
        setSelectedIds(new Set());
        return;
      }
      const data = await fetchAdminOrders(filters);
      setOrders(data.orders || []);
      setTotalOrders(Number(data.total || (data.orders || []).length));
      setExpectedCouriers({});
      setSelectedIds(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isProspects, tab, page]);

  useEffect(() => {
    setPage(1);
  }, [isProspects, tab]);

  useEffect(() => {
    if (isProspects || tab !== "pending" || orders.length === 0) {
      setExpectedCouriers({});
      return;
    }
    let active = true;
    const loadExpectedCouriers = async () => {
      const entries = await Promise.all(orders.filter((order) => !order.courier).map(async (order) => {
        try {
          const quote = await fetchAdminCourierQuote(order.id, orderNumberOf(order)) as CourierQuote;
          const lowest = quote.couriers?.[0];
          return lowest ? [order.id, { id: Number(lowest.courier_id), name: lowest.courier_name, cost: Number(lowest.cost), weight: Number(quote.dimensions?.weight_grams || 0) }] as const : null;
        } catch {
          return null;
        }
      }));
      if (active) setExpectedCouriers(Object.fromEntries(entries.filter((entry): entry is readonly [string, { id: number; name: string; cost: number; weight: number }] => Boolean(entry))));
    };
    void loadExpectedCouriers();
    return () => { active = false; };
  }, [isProspects, tab, orders]);

  const toggleSelected = (id: string) => setSelectedIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const selectCurrentPage = () => setSelectedIds((current) => { const next = new Set(current); if (selectedOnPage.length === pageIds.length) pageIds.forEach((id) => next.delete(id)); else pageIds.forEach((id) => next.add(id)); return next; });
  const runBulk = async () => {
    if (!bulkAction || selectedIds.size === 0) return;
    const reason = bulkAction === "cancel" ? window.prompt("Cancellation reason", "Bulk admin cancellation") : undefined;
    if (bulkAction === "cancel" && !reason) return;
    if (!window.confirm(`Run ${bulkAction.replaceAll("_", " ")} for ${selectedIds.size} selected order(s)?`)) return;
    setBulkRunning(true); setBulkResult(null);
    try { const data = await bulkAdminOrders({ order_ids: [...selectedIds], action: bulkAction, reason }) as { summary: { success: number; failed: number; skipped: number } }; setBulkResult(data.summary); toast.success(`${data.summary.success} succeeded · ${data.summary.failed} failed · ${data.summary.skipped} skipped`); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Bulk operation failed"); }
    finally { setBulkRunning(false); }
  };

  const saveStatus = async (id: string, patch: Record<string, unknown>) => {
    try {
      const data = await updateAdminOrder(id, patch);
      setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...data.order } : o)));
      setSelected((s) => (s?.id === id ? { ...s, ...data.order } : s));
      toast.success("Order updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  const applyAction = async (action: Promise<{ order: OrderRow }>, success: string) => {
    try {
      const data = await action;
      setOrders((prev) => prev.map((o) => (o.id === data.order.id ? { ...o, ...data.order } : o)));
      setSelected((s) => (s?.id === data.order.id ? { ...s, ...data.order } : s));
      toast.success(success);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    }
  };

  const acceptOrder = async (id: string, courierId?: number) => {
    setAcceptingId(id);
    setAssigningCourierId(courierId ?? null);
    try {
      await applyAction(acceptAdminOrder(id, courierId, selected ? orderNumberOf(selected) : null), courierId == null ? "Order accepted and lowest-cost courier assigned" : "Selected courier assigned");
    } finally {
      setAcceptingId(null);
      setAssigningCourierId(null);
    }
  };

  const printLabel = async (id: string) => {
    setLabelLoading(true);
    try {
      const data = await fetchAdminLabel(id);
      const rawLabel = String(data.label?.label || "").trim();
      if (!rawLabel) throw new Error("Label is not available yet");
      setLabelPreview(/^data:image\//i.test(rawLabel) || /^https?:\/\//i.test(rawLabel)
        ? rawLabel
        : `data:image/png;base64,${rawLabel}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not print label");
    } finally {
      setLabelLoading(false);
    }
  };

  const printLabelPreview = () => {
    const cleanup = () => document.body.classList.remove("printing-label");
    document.body.classList.add("printing-label");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  };

  const trackOrder = async (id: string) => {
    try {
      const data = await syncAdminCourierStatus(id);
      setTracking((data.tracking || null) as TrackingSnapshot | null);
      setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...data.order } : o)));
      setSelected((s) => (s?.id === id ? { ...s, ...data.order } : s));
      toast.success("Tracking journey loaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load tracking");
    }
  };

  const rowAction = async (order: OrderRow, action: string) => {
    if (action === "view" || action === "manual") {
      setSelected(order);
      setCourierQuote(null);
      setTracking(null);
      setPickupDate(order.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
      return;
    }
    if (action === "cancel") {
      if (!window.confirm(`Cancel order ${orderNumberOf(order)}?`)) return;
      await applyAction(cancelAdminOrder(order.id), "Order cancelled");
    }
  };

  useEffect(() => {
    if (!selected || selected.order_status !== "pending" && selected.order_status !== "new" || UNPAID_STATUSES.includes(selected.payment_status)) return;
    setCourierQuoteLoading(true);
    void fetchAdminCourierQuote(selected.id, orderNumberOf(selected))
      .then((data) => setCourierQuote(data as CourierQuote))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not calculate courier rates"))
      .finally(() => setCourierQuoteLoading(false));
  }, [selected?.id, selected?.order_status, selected?.payment_status]);

  const lineItems = (o: OrderRow) => o.order_items || o.items || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl">{isProspects ? "Prospect orders" : "Orders"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isProspects ? "Payment-started orders that are not successfully paid" : "Customer orders from checkout"}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            downloadOrdersCsv(isProspects ? filters : { ...filters, payment_status: tab })
              .then(() => toast.success("CSV downloaded"))
              .catch((e) => toast.error(e.message))
          }
        >
          Export CSV
        </Button>
      </div>

      <div className="grid gap-3 border bg-card p-4 md:grid-cols-4">
        <input
          placeholder="Search order / name / phone / AWB"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 border px-3 text-sm md:col-span-3"
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 border px-3 text-sm">
          <option value="">All order status</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <div className="flex gap-2 md:col-span-4">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 border px-3 text-sm" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 border px-3 text-sm" />
          <Button type="button" variant="ink" onClick={() => void load()}>
            Apply filters
          </Button>
        </div>
      </div>

      {!isProspects && <div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Order workflow buckets">
          {WORKFLOW_TABS.map((t) => (
            <Button
              key={t.id}
              type="button"
              variant={tab === t.id ? "ink" : "outline"}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
            >
          {t.label}{tab === t.id && !isProspects ? ` (${totalOrders})` : ""}
            </Button>
          ))}
        </div>
        {tab === "pending" && (
          <p className="mt-3 border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Review the order and accept it. Accepted orders move to Waiting to be packed and receive the lowest-cost available courier.
          </p>
        )}
      </div>}
      {isProspects && (
        <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          These customers reached payment but payment was not completed successfully. Use View order to inspect the full attempt before following up.
        </p>
      )}

      <div className="overflow-x-auto border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b bg-white p-3 text-sm"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={pageIds.length > 0 && selectedOnPage.length === pageIds.length} onChange={selectCurrentPage} /> Select current page</label><span className="text-muted-foreground">{selectedIds.size} selected</span>{selectedIds.size > 0 && <><select value={bulkAction} onChange={(e) => setBulkAction(e.target.value)} className="h-9 border px-2 text-xs"><option value="">Bulk action</option><option value="accept">Accept & assign courier</option><option value="pack">Mark packed / dispatch</option><option value="refresh_tracking">Refresh tracking</option><option value="print_labels">Prepare labels</option><option value="cancel">Cancel orders</option></select><Button type="button" size="sm" variant="ink" disabled={!bulkAction || bulkRunning} onClick={() => void runBulk()}>{bulkRunning ? "Processing…" : "Run action"}</Button><Button type="button" size="sm" variant="outline" onClick={() => setSelectedIds(new Set())}>Clear</Button></>}{bulkResult && <span className="text-xs text-muted-foreground">Last result: {bulkResult.success} succeeded, {bulkResult.failed} failed, {bulkResult.skipped} skipped</span>}</div>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b bg-secondary/60 text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3"><span className="sr-only">Select</span></th><th className="p-3">Order ID</th>
              <th className="p-3">Date</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Phone</th>
              <th className="p-3">Total</th>
              <th className="p-3">Payment</th>
              <th className="p-3">Status</th>
              <th className="p-3">Courier</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={10} className="p-6 text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && visibleOrders.length === 0 && (
              <tr>
                <td colSpan={10} className="p-6 text-muted-foreground">
                  No orders in {WORKFLOW_TABS.find((item) => item.id === tab)?.label}.
                </td>
              </tr>
            )}
            {visibleOrders.map((o) => (
              <tr
                key={o.id}
                className="cursor-pointer border-b last:border-0 hover:bg-accent/40"
                onClick={() => {
                  setSelected(o);
                  setCourierQuote(null);
                  setTracking(null);
                  setPickupDate(o.pickup_date || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
                }}
              >
                <td className="p-3" onClick={(event) => event.stopPropagation()}><input aria-label={`Select ${orderNumberOf(o)}`} type="checkbox" checked={selectedIds.has(o.id)} onChange={() => toggleSelected(o.id)} /></td>
                <td className="p-3 font-mono text-xs font-semibold">{orderNumberOf(o)}</td>
                <td className="p-3">{new Date(o.created_at).toLocaleString()}</td>
                <td className="p-3">{o.customer_name}</td>
                <td className="p-3">{o.phone}</td>
                <td className="p-3">₹{(o.total_paise / 100).toFixed(2)}</td>
                <td className="p-3">
                  <span className="inline-block bg-secondary px-2 py-0.5 text-[0.65rem] uppercase tracking-wider">
                    {o.payment_mode === "cod_advance" ? "COD" : "Prepaid"}
                  </span>
                  <p className="mt-1 text-xs capitalize">{(o.payment_status || "").replaceAll("_", " ")}</p>
                  {o.payment_mode === "cod_advance" && (
                    <p className="text-xs text-muted-foreground">
                      Advance ₹{((o.advance_paise || 0) / 100).toFixed(0)} · Due ₹
                      {((o.balance_due_paise || 0) / 100).toFixed(0)}
                    </p>
                  )}
                </td>
                <td className="p-3">
                  <span
                    className={`inline-block px-2 py-0.5 text-[0.65rem] uppercase tracking-wider ${statusBadgeClass(o.order_status)}`}
                  >
                    {o.order_status.replace(/_/g, " ")}
                  </span>
                </td>
                <td className="p-3">
                  {o.courier ? <>{o.courier}{o.courier_cost != null ? ` (₹${Number(o.courier_cost).toFixed(2)})` : ""}</> : expectedCouriers[o.id] ? <><span className="font-medium">{expectedCouriers[o.id].name}</span><span className="block text-xs text-muted-foreground">Auto for {expectedCouriers[o.id].weight}g · ₹{expectedCouriers[o.id].cost.toFixed(2)}</span></> : "Calculating…"}
                </td>
                <td className="p-3" onClick={(event) => event.stopPropagation()}>
                  <div className="flex min-w-[190px] items-center gap-2">
                    {!isProspects && workflowTabOf(o) === "pending" && (
                      <Button
                        type="button"
                        variant="ink"
                        size="sm"
                        disabled={acceptingId !== null}
                        onClick={() => void acceptOrder(o.id, expectedCouriers[o.id]?.id)}
                      >
                        {acceptingId === o.id ? (
                          <><span className="inline-block size-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> Assigning…</>
                        ) : "Accept"}
                      </Button>
                    )}
                    <select
                      aria-label={`Actions for ${orderNumberOf(o)}`}
                      defaultValue=""
                      className="h-9 border bg-white px-2 text-xs"
                      onChange={(event) => {
                        const action = event.target.value;
                        event.currentTarget.value = "";
                        void rowAction(o, action);
                      }}
                    >
                      <option value="">Actions</option>
                      <option value="view">View order</option>
                      {!isProspects && !['shipped', 'delivered', 'exceptions'].includes(workflowTabOf(o)) && <option value="manual">Assign manually</option>}
                      {!['shipped', 'delivered', 'exceptions'].includes(workflowTabOf(o)) && <option value="cancel">Cancel order</option>}
                    </select>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filteredVisibleOrders.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalOrders)} of {totalOrders}</p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            <span className="text-xs text-muted-foreground">Page {page} of {pageCount}</span>
            <Button type="button" variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </div>
      )}

      <style>{`@media print {
        body.printing-label > * { visibility: hidden !important; }
        body.printing-label .label-print-area,
        body.printing-label .label-print-area * { visibility: visible !important; }
        body.printing-label .label-print-area { position: absolute !important; inset: 0 !important; width: 100% !important; background: white !important; padding: 24px !important; }
        body.printing-label .label-print-actions { display: none !important; }
      }`}</style>
      <Dialog open={Boolean(selected)} onOpenChange={(o) => { if (!o) { setSelected(null); setLabelPreview(""); } }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>Order detail</DialogTitle>
              </DialogHeader>
              <div className="mt-6 space-y-4 text-sm">
                <p className="font-mono text-sm font-semibold">{orderNumberOf(selected)}</p>
                <div>
                  <p className="font-medium">{selected.customer_name}</p>
                  <p>{selected.phone}</p>
                  <p>{selected.email}</p>
                </div>
                <div>
                  <p className="text-xs tracking-wider text-muted-foreground uppercase">Shipping</p>
                  <p className="mt-1">
                    {selected.address?.line1}
                    <br />
                    {selected.address?.city} {selected.address?.state} {selected.address?.postal}
                    <br />
                    {selected.address?.country}
                  </p>
                </div>
                <div>
                  <p className="text-xs tracking-wider text-muted-foreground uppercase">Items</p>
                  <ul className="mt-2 space-y-2">
                    {lineItems(selected).map((item, i) => (
                      <li key={i} className="flex justify-between gap-3 border-b pb-2">
                        <span>
                          {item.name_snapshot} × {item.quantity}
                        </span>
                        <span>
                          ₹{((item.price_paise_snapshot * item.quantity) / 100).toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 font-serif text-xl">
                    Total ₹{(selected.total_paise / 100).toFixed(2)}
                  </p>
                  {selected.shipping_charge != null && selected.shipping_charge > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Incl. shipping ₹{(selected.shipping_charge / 100).toFixed(2)}
                    </p>
                  )}
                </div>
                <div className="space-y-1 border bg-secondary/30 p-3 text-sm">
                  <p className="text-xs tracking-wider text-muted-foreground uppercase">Payment</p>
                  <p>{selected.payment_mode === "cod_advance" ? "Cash on Delivery" : "Prepaid"}</p>
                  <p className="capitalize">{(selected.payment_status || "").replaceAll("_", " ")}</p>
                  <p>Order total ₹{((selected.total_paise || 0) / 100).toFixed(2)}</p>
                  {selected.payment_mode === "cod_advance" && (
                    <>
                      <p>Advance paid ₹{((selected.advance_paise || 0) / 100).toFixed(2)}</p>
                      <p>Balance due on delivery ₹{((selected.balance_due_paise || 0) / 100).toFixed(2)}</p>
                      <p>COD collectible ₹{((selected.cod_amount_paise || selected.balance_due_paise || 0) / 100).toFixed(2)}</p>
                      <p className="capitalize">COD status: {(selected.cod_status || "none").replaceAll("_", " ")}</p>
                      <p>Advance refund: {(selected.advance_refund_status || "not required").replaceAll("_", " ")}</p>
                    </>
                  )}
                  <p className="text-xs text-muted-foreground">Razorpay order: {selected.razorpay_order_id || "—"}</p>
                  <p className="text-xs text-muted-foreground">Razorpay payment: {selected.razorpay_payment_id || "—"}</p>
                  {selected.cod_remitted_at && (
                    <p className="text-xs text-muted-foreground">
                      Remitted {new Date(selected.cod_remitted_at).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="space-y-3 border bg-secondary/40 p-3">
                  <p className="text-xs tracking-wider uppercase">Seller workflow</p>
                  <span
                    className={`inline-block px-2 py-0.5 text-[0.65rem] uppercase tracking-wider ${statusBadgeClass(selected.order_status)}`}
                  >
                    {selected.order_status.replace(/_/g, " ")}
                  </span>
                  {selected.courier && (
                    <p className="text-xs text-muted-foreground">
                      Courier: <span className="font-medium text-foreground">{selected.courier}</span>
                      {selected.courier_cost != null ? ` · ₹${Number(selected.courier_cost).toFixed(2)}` : ""}
                    </p>
                  )}
                  {selected.pickup_date && <p className="text-xs text-muted-foreground">Pickup date: {selected.pickup_date}</p>}
                  {acceptingId === selected.id && (
                    <p className="flex items-center gap-2 text-xs text-amber-800">
                      <span className="inline-block size-3 animate-spin rounded-full border-2 border-amber-800 border-t-transparent" />
                      Assigning the lowest-cost available courier…
                    </p>
                  )}
                  {workflowTabOf(selected) === "pending" && !UNPAID_STATUSES.includes(selected.payment_status) && (
                    <div className="space-y-3 border bg-white p-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider">Courier availability</p>
                        <p className="mt-1 text-xs text-muted-foreground">Rates calculated for pickup {courierQuote?.pickup_pincode || "—"} → delivery {courierQuote?.delivery_pincode || selected.address?.postal || "—"}.</p>
                      </div>
                      {courierQuoteLoading ? <p className="text-xs text-muted-foreground">Checking all couriers and package dimensions…</p> : courierQuote ? <>
                        <p className="text-xs text-muted-foreground">Package: {courierQuote.dimensions.weight_grams} g · {courierQuote.dimensions.length} × {courierQuote.dimensions.width} × {courierQuote.dimensions.height} cm (all books and quantities)</p>
                        {courierQuote.couriers.length === 0 ? <p className="text-xs text-red-700">No courier is serviceable for this route and package size.</p> : <div className="overflow-x-auto"><p className="mb-2 text-xs font-semibold text-primary">Auto-assignment selects the lowest available rate for this {courierQuote.dimensions.weight_grams}g package.</p><table className="w-full text-xs"><thead><tr className="border-b text-left text-muted-foreground"><th className="py-2">Courier</th><th className="py-2">Estimated cost</th><th className="py-2">Service</th><th className="py-2 text-right">Action</th></tr></thead><tbody>{courierQuote.couriers.map((courier, index) => <tr key={courier.courier_id} className="border-b last:border-0"><td className="py-2 font-semibold">{courier.courier_name}{index === 0 && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">Lowest</span>}</td><td className="py-2">{Number.isFinite(courier.cost) ? `₹${Number(courier.cost).toFixed(2)}` : "Unavailable"}</td><td className="py-2 text-emerald-700">Available</td><td className="py-2 text-right"><Button type="button" size="sm" variant={index === 0 ? "ink" : "outline"} disabled={acceptingId !== null} onClick={() => void acceptOrder(selected.id, courier.courier_id)}>{assigningCourierId === courier.courier_id ? "Assigning…" : "Assign"}</Button></td></tr>)}</tbody></table></div>}
                      </> : null}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {workflowTabOf(selected) === "pending" && !UNPAID_STATUSES.includes(selected.payment_status) && (
                      <Button
                        type="button"
                        variant="ink"
                        size="sm"
                        disabled={acceptingId !== null}
                        onClick={() => void acceptOrder(selected.id)}
                      >
                        {acceptingId === selected.id ? "Assigning courier…" : "Accept order"}
                      </Button>
                    )}
                    {workflowTabOf(selected) === "waiting_to_be_packed" && (
                      <>
                        {selected.awb && (
                          <Button type="button" variant="outline" size="sm" disabled={labelLoading} onClick={() => void printLabel(selected.id)}>
                            {labelLoading ? "Loading label…" : "View shipping label"}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ink"
                          size="sm"
                          onClick={() => void applyAction(packAdminOrder(selected.id), "Packed; pickup scheduled for the latest available date")}
                        >
                          Pack now
                        </Button>
                        <label className="flex items-center gap-2 text-xs">
                          <span>Pickup date</span>
                          <input type="date" value={pickupDate} onChange={(event) => setPickupDate(event.target.value)} className="h-9 border bg-white px-2" />
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!pickupDate}
                          onClick={() => void applyAction(scheduleAdminPickup(selected.id, pickupDate), "Packed and pickup date scheduled")}
                        >
                          Pack & schedule
                        </Button>
                      </>
                    )}
                    {["waiting_to_be_picked", "shipped"].includes(workflowTabOf(selected)) && (
                      <Button type="button" variant="outline" size="sm" onClick={() => void applyAction(syncAdminCourierStatus(selected.id), "Courier status synced") }>
                        Sync courier status
                      </Button>
                    )}
                    {["shipped", "delivered"].includes(workflowTabOf(selected)) && selected.awb && (
                      <Button type="button" variant="ink" size="sm" onClick={() => void trackOrder(selected.id)}>
                        Track shipment
                      </Button>
                    )}
                  </div>
                  {labelPreview && (
                    <div className="label-print-area space-y-3 border bg-white p-3">
                      <div className="label-print-actions flex flex-wrap gap-2">
                        <Button type="button" variant="ink" size="sm" onClick={printLabelPreview}>Print / Save as PDF</Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => setLabelPreview("")}>Close label</Button>
                      </div>
                      <img src={labelPreview} alt="Shipping label preview" className="mx-auto block max-h-[55vh] max-w-full object-contain" />
                    </div>
                  )}
                  {tracking && (
                    <div className="space-y-3 border bg-white p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs tracking-wider text-muted-foreground uppercase">Tracking journey</p>
                          <p className="mt-1 font-medium">{tracking.current_status || "Status unavailable"}</p>
                        </div>
                        <span className="font-mono text-xs">{tracking.awb_number || selected.awb}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                        <p>Courier: <span className="text-foreground">{tracking.courier || selected.courier || "—"}</span></p>
                        <p>Expected: <span className="text-foreground">{tracking.expected_delivery_date || "—"}</span></p>
                      </div>
                      {trackingJourney(tracking).length > 0 ? (
                        <ol className="space-y-3 border-l pl-4">
                          {trackingJourney(tracking).map((scan, index) => (
                            <li key={`${index}-${scanText(scan, ["status", "activity", "scan"])}`} className="relative">
                              <span className="absolute -left-[1.35rem] top-1 size-2 rounded-full bg-primary" />
                              <p className="font-medium">{scanText(scan, ["status", "activity", "scan", "description"])}</p>
                              <p className="text-xs text-muted-foreground">
                                {scanText(scan, ["location", "city", "hub"])} · {scanText(scan, ["date", "status_time", "time", "created_at"])}
                              </p>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-muted-foreground">No scan events have been returned by the courier yet.</p>
                      )}
                    </div>
                  )}
                  <label className="block text-xs tracking-wider uppercase">
                    Courier name
                    <input
                      value={selected.courier || ""}
                      onChange={(event) => setSelected({ ...selected, courier: event.target.value })}
                      placeholder="Example: India Post"
                      className="mt-1 h-10 w-full border bg-white px-3 text-sm normal-case tracking-normal"
                    />
                  </label>
                  <label className="block text-xs tracking-wider uppercase">
                    Tracking number
                    <input
                      value={selected.tracking_number || selected.awb || ""}
                      onChange={(event) => setSelected({ ...selected, tracking_number: event.target.value })}
                      placeholder="Enter tracking number"
                      className="mt-1 h-10 w-full border bg-white px-3 font-mono text-sm normal-case tracking-normal"
                    />
                  </label>
                  <label className="block text-xs tracking-wider uppercase">
                    Tracking URL
                    <input
                      type="url"
                      value={selected.tracking_url || ""}
                      onChange={(event) => setSelected({ ...selected, tracking_url: event.target.value })}
                      placeholder="https://courier.example/track/..."
                      className="mt-1 h-10 w-full border bg-white px-3 text-sm normal-case tracking-normal"
                    />
                  </label>
                  {selected.payment_mode === "cod_advance" && (
                    <p className="text-xs">
                      Label collectible ₹{((selected.cod_amount_paise || selected.balance_due_paise || 0) / 100).toFixed(2)}
                    </p>
                  )}
                  {selected.tracking_url && (
                    <a
                      href={selected.tracking_url}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-xs underline"
                    >
                      Open tracking link
                    </a>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button
                      type="button"
                      variant="ink"
                      size="sm"
                      onClick={() => {
                        void saveStatus(selected.id, {
                          courier: selected.courier || null,
                          tracking_number: selected.tracking_number || selected.awb || null,
                          tracking_url: selected.tracking_url || null,
                        });
                      }}
                    >
                      Save tracking details
                    </Button>
                    {selected.payment_status === "cod_collected_pending_remittance" && (
                      <Button
                        type="button"
                        variant="ink"
                        size="sm"
                        onClick={() =>
                          void remitCodOrder(selected.id)
                            .then((data) => {
                              setOrders((prev) => prev.map((o) => (o.id === selected.id ? { ...o, ...data.order } : o)));
                              setSelected((s) => (s?.id === selected.id ? { ...s, ...data.order } : s));
                              toast.success(data.already ? "Already remitted" : "COD marked remitted");
                            })
                            .catch((e) => toast.error(e.message))
                        }
                      >
                        Mark COD remitted
                      </Button>
                    )}
                    {selected.advance_refund_status === "refundable" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void refundCodAdvance(selected.id)
                            .then((data) => {
                              setOrders((prev) => prev.map((o) => (o.id === selected.id ? { ...o, ...data.order } : o)));
                              setSelected((s) => (s?.id === selected.id ? { ...s, ...data.order } : s));
                              toast.success(data.already ? "Already refunded" : "Advance refunded");
                            })
                            .catch((e) => toast.error(e.message))
                        }
                      >
                        Refund advance
                      </Button>
                    )}
                    {selected.label_url && (
                      <Button type="button" variant="outline" size="sm" asChild>
                        <a href={selected.label_url} target="_blank" rel="noreferrer">
                          Download label
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                <label className="block text-xs tracking-wider uppercase">
                  Order status
                  <select
                    className="mt-1 h-10 w-full border px-3 text-sm normal-case"
                    value={selected.order_status}
                    onChange={(e) => void saveStatus(selected.id, { order_status: e.target.value })}
                  >
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>

                {selected.payment_mode === "cod_advance" && selected.payment_status === "advance_paid" && selected.phone && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      const phone = String(selected.phone).replace(/\D/g, "");
                      const msg = encodeURIComponent(
                        codConfirmationText({
                          orderNumber: selected.address?.order_number,
                          advancePaise: selected.advance_paise || 0,
                          balanceDuePaise: selected.balance_due_paise || 0,
                        }),
                      );
                      window.open(`https://wa.me/91${phone.slice(-10)}?text=${msg}`, "_blank", "noreferrer");
                    }}
                  >
                    Send COD details (WhatsApp)
                  </Button>
                )}

                {selected.order_status === "delivered" && selected.phone && (
                  <Button
                    type="button"
                    variant="ink"
                    className="w-full"
                    onClick={() => {
                      const phone = String(selected.phone).replace(/\D/g, "");
                      const msg = encodeURIComponent(
                        `Hi ${selected.customer_name}! Hope you're enjoying your book from Satwika Book Store. Would you share a short review? Reply here — with your permission we may feature it on our site. Thank you!`,
                      );
                      window.open(`https://wa.me/${phone}?text=${msg}`, "_blank", "noreferrer");
                    }}
                  >
                    Request book review (WhatsApp)
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
