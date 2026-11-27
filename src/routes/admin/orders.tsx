import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { codConfirmationText } from "@/lib/cod-copy";
import {
  downloadOrdersCsv,
  fetchAdminOrders,
  refundCodAdvance,
  remitCodOrder,
  updateAdminOrder,
} from "@/lib/admin-api";

export const Route = createFileRoute("/admin/orders")({
  head: () => ({
    meta: [{ title: "Orders — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminOrders,
});

type OrderRow = {
  id: string;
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
  created_at: string;
  order_items?: Array<{
    id: string;
    name_snapshot: string;
    price_paise_snapshot: number;
    quantity: number;
  }>;
  items?: Array<{
    name_snapshot: string;
    price_paise_snapshot: number;
    quantity: number;
  }>;
};

const ORDER_STATUSES = [
  "new",
  "packed",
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

const PAYMENT_TABS = [
  { id: "paid", label: "Paid" },
  { id: "pending", label: "Pending" },
] as const;

type PaymentTab = (typeof PAYMENT_TABS)[number]["id"];

function paymentTabOf(o: { payment_status: string }): PaymentTab {
  return UNPAID_STATUSES.includes(o.payment_status) ? "pending" : "paid";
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

function AdminOrders() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<PaymentTab>("paid");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filters = useMemo(
    () => ({
      q: q || undefined,
      status: status || undefined,
      from: from ? new Date(from).toISOString() : undefined,
      to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
    }),
    [q, status, from, to],
  );

  const visibleOrders = orders.filter((o) => paymentTabOf(o) === tab);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminOrders(filters);
      setOrders(data.orders || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const lineItems = (o: OrderRow) => o.order_items || o.items || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl">Orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">Customer orders from checkout</p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            downloadOrdersCsv({ ...filters, payment_status: tab })
              .then(() => toast.success("CSV downloaded"))
              .catch((e) => toast.error(e.message))
          }
        >
          Export CSV
        </Button>
      </div>

      <div className="grid gap-3 border bg-card p-4 md:grid-cols-4">
        <input
          placeholder="Search name / phone / id"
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

      <div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Payment section">
          {PAYMENT_TABS.map((t) => (
            <Button
              key={t.id}
              type="button"
              variant={tab === t.id ? "ink" : "outline"}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label} ({orders.filter((o) => paymentTabOf(o) === t.id).length})
            </Button>
          ))}
        </div>
        {tab === "pending" && (
          <p className="mt-3 border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Payment is not confirmed for these orders. Check Razorpay before packing or shipping any of them.
          </p>
        )}
      </div>

      <div className="overflow-x-auto border bg-card">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b bg-secondary/60 text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3">Order ID</th>
              <th className="p-3">Date</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Phone</th>
              <th className="p-3">Total</th>
              <th className="p-3">Payment</th>
              <th className="p-3">Status</th>
              <th className="p-3">Tracking</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={8} className="p-6 text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && visibleOrders.length === 0 && (
              <tr>
                <td colSpan={8} className="p-6 text-muted-foreground">
                  No {tab} orders.
                </td>
              </tr>
            )}
            {visibleOrders.map((o) => (
              <tr
                key={o.id}
                className="cursor-pointer border-b last:border-0 hover:bg-accent/40"
                onClick={() => setSelected(o)}
              >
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
                <td className="p-3 font-mono text-xs">{o.tracking_number || o.awb || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>Order detail</SheetTitle>
              </SheetHeader>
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
                  <p className="text-xs tracking-wider uppercase">Manual fulfilment</p>
                  <span
                    className={`inline-block px-2 py-0.5 text-[0.65rem] uppercase tracking-wider ${statusBadgeClass(selected.order_status)}`}
                  >
                    {selected.order_status.replace(/_/g, " ")}
                  </span>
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
                        const hasTracking = Boolean(selected.tracking_number || selected.awb || selected.tracking_url);
                        const promote = hasTracking && ["new", "packed"].includes(selected.order_status || "new");
                        void saveStatus(selected.id, {
                          courier: selected.courier || null,
                          tracking_number: selected.tracking_number || selected.awb || null,
                          tracking_url: selected.tracking_url || null,
                          ...(promote ? { order_status: "shipped" } : {}),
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
        </SheetContent>
      </Sheet>
    </div>
  );
}
