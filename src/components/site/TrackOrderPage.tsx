import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiUrl } from "@/lib/api";
import { PageHeader } from "@/components/site/bits";

const steps = [
  "Order placed",
  "Packed",
  "Shipped",
  "In transit",
  "Out for delivery",
  "Delivered",
] as const;

const statusIndex: Record<string, number> = {
  new: 0,
  packed: 1,
  shipped: 2,
  in_transit: 3,
  out_for_delivery: 4,
  delivered: 5,
  rto: 2,
  cancelled: 0,
};

export function TrackOrderPage() {
  const [num, setNum] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<"none" | "found" | "missing">("none");
  const [activeStep, setActiveStep] = useState(0);
  const [statusLabel, setStatusLabel] = useState("");
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null);
  const [courier, setCourier] = useState<string | null>(null);
  const [awb, setAwb] = useState<string | null>(null);
  const [etd, setEtd] = useState<string | null>(null);
  const [activities, setActivities] = useState<Array<{ date?: string; activity?: string; location?: string }>>(
    [],
  );
  const [codNote, setCodNote] = useState<string | null>(null);

  return (
    <div className="mx-auto max-w-lg px-4">
      <PageHeader title="Track your order">
        Enter the order number from your confirmation and the phone used at checkout.
      </PageHeader>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void (async () => {
            setLoading(true);
            setResult("none");
            setTrackingUrl(null);
            try {
              const res = await fetch(apiUrl("/api/orders/track"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderNumber: num.trim(),
                  phone: phone.trim(),
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (data.found && data.order) {
                const st = String(data.order.order_status || "new");
                setActiveStep(statusIndex[st] ?? 0);
                setStatusLabel(st.replace(/_/g, " "));
                setTrackingUrl(data.order.tracking_url || null);
                setCourier(data.order.courier || null);
                setAwb(data.order.awb || data.order.tracking_number || null);
                setEtd(data.order.etd || null);
                setActivities(Array.isArray(data.order.activities) ? data.order.activities.slice(0, 8) : []);
                setCodNote(
                  data.order.payment_mode === "cod_advance" ? data.order.confirmation_message || null : null,
                );
                setResult("found");
                return;
              }
              setResult("missing");
            } catch {
              setResult("missing");
            } finally {
              setLoading(false);
            }
          })();
        }}
      >
        <input
          required
          maxLength={40}
          value={num}
          onChange={(e) => setNum(e.target.value)}
          placeholder="Order number (e.g. SN-A1B2C3)"
          className="h-12 w-full border bg-card px-4 text-sm"
        />
        <input
          required
          type="tel"
          maxLength={15}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (as on the order)"
          className="h-12 w-full border bg-card px-4 text-sm"
        />
        <Button variant="ink" size="lg" className="w-full" type="submit" disabled={loading}>
          {loading ? "Looking up…" : "Track"}
        </Button>
      </form>
      {result === "missing" && (
        <p className="mt-6 text-center text-sm text-destructive">
          We couldn&apos;t find an order with those details.
        </p>
      )}
      {result === "found" && (
        <div className="mt-10 space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="border bg-secondary px-3 py-1 text-xs uppercase tracking-wider">
              {statusLabel}
            </span>
            {courier && <span className="text-xs text-muted-foreground">{courier}</span>}
            {awb && <span className="font-mono text-xs text-muted-foreground">AWB {awb}</span>}
          </div>
          {codNote && <p className="text-sm">{codNote}</p>}
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={s} className="flex items-center gap-3">
                <span
                  className={
                    i <= activeStep ? "size-3 rounded-full bg-primary" : "size-3 rounded-full bg-border"
                  }
                />
                <span className={i <= activeStep ? "" : "text-muted-foreground"}>{s}</span>
              </li>
            ))}
          </ol>
          {etd && <p className="text-sm text-muted-foreground">Estimated delivery: {etd}</p>}
          {trackingUrl && (
            <a
              href={trackingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-sm underline underline-offset-4"
            >
              Open courier tracking
            </a>
          )}
          {activities.length > 0 && (
            <ul className="space-y-2 text-sm">
              {activities.map((a, i) => (
                <li key={`${a.date}-${i}`} className="border-b pb-2">
                  <p>{a.activity || "Update"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[a.date, a.location].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
