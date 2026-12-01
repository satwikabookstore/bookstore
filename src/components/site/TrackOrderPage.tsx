import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  PackageCheck,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiUrl } from "@/lib/api";
import { PageHeader } from "@/components/site/bits";

/** Written by the order confirmation page so customers never retype their details. */
export const LAST_ORDER_KEY = "satwika-book-store-last-order";

const steps = ["Order confirmed", "Packed", "Shipped", "Delivered"] as const;

/** Admin statuses collapsed into what a customer cares about. */
const statusIndex: Record<string, number> = {
  new: 0,
  waiting_to_be_packed: 1,
  packed: 1,
  waiting_to_be_picked: 1,
  picked: 2,
  shipped: 2,
  in_transit: 2,
  out_for_delivery: 2,
  rto: 2,
  delivered: 3,
  cancelled: 0,
};

type OrderSummary = {
  orderNumber: string;
  created_at: string | null;
  total_paise: number | null;
  order_status: string;
  items: string[];
  shipped: boolean;
};

type Tracked = {
  orderNumber: string;
  status: string;
  courier: string | null;
  awb: string | null;
  url: string | null;
  placedAt: string | null;
  courierOrderId: string | null;
  referenceId: string | null;
  liveStatus: string | null;
  expectedDelivery: string | null;
  statusTime: string | null;
  scans: Array<Record<string, unknown>>;
};

function readLast(): { number?: string; phone?: string } {
  try {
    return JSON.parse(localStorage.getItem(LAST_ORDER_KEY) || "{}") as {
      number?: string;
      phone?: string;
    };
  } catch {
    return {};
  }
}

function saveLast(value: { number?: string; phone: string }) {
  try {
    localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

const statusText = (s: string, shipped: boolean) =>
  s === "cancelled"
    ? "Cancelled"
    : s === "delivered"
      ? "Delivered"
      : shipped || ["shipped", "in_transit", "out_for_delivery"].includes(s)
        ? "Shipped"
        : "Being processed";

export function TrackOrderPage() {
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [order, setOrder] = useState<Tracked | null>(null);
  const [copied, setCopied] = useState(false);
  const autoRan = useRef(false);

  const openOrder = async (orderNumber: string, phoneNumber: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl("/api/orders/track"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber, phone: phoneNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.found && data.order) {
        const o = data.order;
        setOrder({
          orderNumber: String(o.orderNumber || orderNumber).toUpperCase(),
          status: String(o.order_status || "new"),
          courier: o.courier || null,
          awb: o.awb || o.tracking_number || null,
          url:
            typeof o.tracking_url === "string" && /^https?:\/\//i.test(o.tracking_url)
              ? o.tracking_url
              : null,
          placedAt: o.created_at || null,
          courierOrderId: o.live_tracking?.order_id || null,
          referenceId: o.live_tracking?.reference_id || null,
          liveStatus: o.live_tracking?.current_status || null,
          expectedDelivery: o.live_tracking?.expected_delivery_date || null,
          statusTime: o.live_tracking?.status_time || null,
          scans: Array.isArray(o.live_tracking?.scan_detail) ? o.live_tracking.scan_detail : [],
        });
      } else {
        setError("We couldn't load that order. Please try again.");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const findOrders = async (phoneNumber: string, preferred?: string) => {
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      const res = await fetch(apiUrl("/api/orders/by-phone"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrders(null);
        setError(data.error || "Could not look up orders. Please try again.");
        return;
      }
      const list = (Array.isArray(data.orders) ? data.orders : []) as OrderSummary[];
      setOrders(list);
      saveLast({ phone: phoneNumber, number: preferred });
      const direct = preferred
        ? list.find((o) => o.orderNumber === preferred.toUpperCase())
        : undefined;
      if (direct) void openOrder(direct.orderNumber, phoneNumber);
      else if (list.length === 1) void openOrder(list[0].orderNumber, phoneNumber);
    } catch {
      setOrders(null);
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Straight from the confirmation page (or a returning customer): no typing needed.
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    const last = readLast();
    if (last.phone) {
      setPhone(last.phone);
      void findOrders(last.phone, last.number);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const phoneDigits = phone.replace(/\D/g, "");
  const hasTracking = Boolean(order && (order.courier || order.awb || order.url));
  const cancelled = order?.status === "cancelled";
  const delivered = order?.status === "delivered";
  const activeStep = order ? (statusIndex[order.status] ?? 0) : 0;

  useEffect(() => {
    if (!order || phoneDigits.length < 10) return;
    const timer = window.setInterval(() => {
      void openOrder(order.orderNumber, phoneDigits);
    }, 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poll the selected order once per minute
  }, [order?.orderNumber, phoneDigits]);

  const copyAwb = async () => {
    if (!order?.awb) return;
    try {
      await navigator.clipboard.writeText(order.awb);
      setCopied(true);
      toast.success("Tracking ID copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 pb-16">
      <PageHeader title="Track your order">
        Enter the phone number you used when ordering.
      </PageHeader>

      {/* Step 1 — phone number */}
      {!orders && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void findOrders(phoneDigits);
          }}
        >
          <input
            required
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={16}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number used at checkout"
            className="h-12 w-full border bg-card px-4 text-sm"
          />
          <Button
            variant="ink"
            size="lg"
            className="w-full"
            type="submit"
            disabled={loading || phoneDigits.length < 10}
          >
            {loading ? "Looking up…" : "Find my orders"}
          </Button>
        </form>
      )}

      {error && <p className="mt-6 text-center text-sm text-destructive">{error}</p>}

      {/* Step 2 — pick an order */}
      {orders && !order && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm">
            <p className="text-muted-foreground">
              {orders.length === 0
                ? "No orders found for"
                : `${orders.length} order${orders.length > 1 ? "s" : ""} found for`}{" "}
              <strong className="text-foreground">{phoneDigits.slice(-10)}</strong>
            </p>
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                setOrders(null);
                setError(null);
              }}
            >
              Change number
            </button>
          </div>

          {orders.length === 0 ? (
            <p className="rounded-xl border bg-secondary/60 p-5 text-sm text-muted-foreground">
              We couldn&apos;t find a paid order with this phone number. Check that you entered the
              same number you used at checkout.
            </p>
          ) : (
            <>
              <p className="font-semibold">Which order do you want to track?</p>
              <ul className="space-y-3">
                {orders.map((o) => (
                  <li key={o.orderNumber}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void openOrder(o.orderNumber, phoneDigits)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left transition hover:border-primary"
                    >
                      <span className="min-w-0">
                        <span className="block font-mono text-sm font-bold">{o.orderNumber}</span>
                        <span className="block truncate text-sm">
                          {o.items.length ? o.items.join(", ") : "Your books"}
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {fmtDate(o.created_at)}
                          {o.total_paise != null &&
                            ` · ₹${(o.total_paise / 100).toLocaleString("en-IN")}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[0.7rem] font-semibold ${
                            o.shipped || o.order_status === "delivered"
                              ? "bg-primary/10 text-primary"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {statusText(o.order_status, o.shipped)}
                        </span>
                        <ChevronRight className="size-4 text-muted-foreground" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {/* Step 3 — order details */}
      {order && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Order</p>
              <p className="text-lg font-bold">{order.orderNumber}</p>
              {order.placedAt && (
                <p className="text-xs text-muted-foreground">Placed on {fmtDate(order.placedAt)}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void openOrder(order.orderNumber, phoneDigits)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold"
            >
              {loading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}{" "}
              Refresh
            </button>
          </div>

          {cancelled ? (
            <p className="rounded-xl border bg-secondary/60 p-4 text-sm">
              This order was cancelled. If you were charged, the refund is processed to your
              original payment method.
            </p>
          ) : (
            <>
              <ol className="grid grid-cols-4 gap-2">
                {steps.map((label, i) => (
                  <li key={label} className="text-center">
                    <span
                      className={`mx-auto flex size-8 items-center justify-center rounded-full text-xs font-bold ${
                        i <= activeStep
                          ? "bg-primary text-primary-foreground"
                          : "bg-border text-muted-foreground"
                      }`}
                    >
                      {i <= activeStep ? <Check className="size-4" /> : i + 1}
                    </span>
                    <span
                      className={`mt-1.5 block text-[0.7rem] leading-tight ${i <= activeStep ? "font-semibold" : "text-muted-foreground"}`}
                    >
                      {label}
                    </span>
                  </li>
                ))}
              </ol>

              {hasTracking ? (
                <div className="space-y-4 rounded-xl border bg-secondary/60 p-5">
                  <p className="flex items-center gap-2 font-semibold">
                    <PackageCheck className="size-5 text-primary" />
                    {delivered ? "Your order was delivered" : "Your order is on its way"}
                  </p>
                  <dl className="space-y-2 text-sm">
                    {order.courier && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">Courier partner</dt>
                        <dd className="font-medium">{order.courier}</dd>
                      </div>
                    )}
                    {order.awb && (
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-muted-foreground">Tracking ID</dt>
                        <dd className="flex items-center gap-2 font-mono font-medium">
                          <span className="select-all">{order.awb}</span>
                          <button
                            type="button"
                            onClick={() => void copyAwb()}
                            aria-label="Copy tracking ID"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                          </button>
                        </dd>
                      </div>
                    )}
                    {order.courierOrderId && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">Courier order ID</dt>
                        <dd className="select-all break-all text-right font-mono text-xs font-medium">{order.courierOrderId}</dd>
                      </div>
                    )}
                    {order.referenceId && order.referenceId !== order.courierOrderId && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">Reference ID</dt>
                        <dd className="select-all break-all text-right font-mono text-xs font-medium">{order.referenceId}</dd>
                      </div>
                    )}
                  </dl>
                  {(order.liveStatus || order.expectedDelivery) && (
                    <div className="space-y-1 border-t pt-3 text-sm">
                      {order.liveStatus && (
                        <p className="flex justify-between gap-4">
                          <span className="text-muted-foreground">Live courier status</span>
                          <span className="font-medium capitalize">{order.liveStatus}</span>
                        </p>
                      )}
                      {order.expectedDelivery && (
                        <p className="flex justify-between gap-4">
                          <span className="text-muted-foreground">Expected delivery</span>
                          <span className="font-medium">{order.expectedDelivery}</span>
                        </p>
                      )}
                      {order.statusTime && <p className="text-xs text-muted-foreground">Updated {order.statusTime}</p>}
                    </div>
                  )}
                  {order.scans.length > 0 && (
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tracking journey</p>
                      <ol className="space-y-2 border-l pl-4 text-xs">
                        {order.scans.slice(0, 8).map((scan, index) => (
                          <li key={`${index}-${String(scan.status || scan.activity || "scan")}`}>
                            <p className="font-medium">{String(scan.status || scan.activity || scan.scan || "Shipment update")}</p>
                            {(scan.location || scan.date_time || scan.scan_date || scan.status_time) && (
                              <p className="text-muted-foreground">{[scan.location, scan.date_time || scan.scan_date || scan.status_time].filter(Boolean).map(String).join(" · ")}</p>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {order.url && (
                    <a
                      href={order.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-semibold text-primary-foreground"
                    >
                      Track on {order.courier || "courier"} website{" "}
                      <ExternalLink className="size-4" />
                    </a>
                  )}
                  <p className="text-xs text-muted-foreground">
                    The link opens the courier&apos;s own page with live parcel updates.
                  </p>
                </div>
              ) : (
                <div className="space-y-1 rounded-xl border bg-secondary/60 p-5">
                  <p className="font-semibold">We&apos;re still assigning a courier partner</p>
                  <p className="text-sm text-muted-foreground">
                    Your books are being packed. As soon as the parcel is handed to a courier, the
                    courier name, tracking ID and tracking link will appear right here. Tap Refresh
                    to check again.
                  </p>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            className="text-sm text-muted-foreground underline underline-offset-4"
            onClick={() => setOrder(null)}
          >
            {orders && orders.length > 1 ? "← Back to my orders" : "Track a different order"}
          </button>
        </div>
      )}
    </div>
  );
}
