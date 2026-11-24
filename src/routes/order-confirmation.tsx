import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Clock3 } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { formatPrice, type Currency } from "@/lib/currency";

export const Route = createFileRoute("/order-confirmation")({
  validateSearch: z.object({ order: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Order confirmed — Satwika Book Store" },
      { name: "description", content: "Thank you for your Satwika Book Store order." },
      { property: "og:title", content: "Order confirmed — Satwika Book Store" },
      { property: "og:description", content: "Thank you for your book order." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Confirmation,
});

interface StoredOrder {
  number: string;
  email: string;
  phone?: string;
  subtotalUsd: number;
  shippingUsd: number;
  currency: Currency;
  rate: number;
  status?: string;
  paymentId?: string | null;
  method?: string;
  paymentMode?: string;
  advancePaise?: number;
  balanceDuePaise?: number;
  totalPaise?: number | null;
  confirmationMessage?: string | null;
}

function Confirmation() {
  const { order } = Route.useSearch();
  const [data, setData] = useState<StoredOrder | null>(null);

  useEffect(() => {
    if (!order) return;
    const raw = localStorage.getItem(`satwika-book-store-order-${order}`);
    if (raw) {
      const stored = JSON.parse(raw) as StoredOrder;
      setData(stored);
      // Lets "Track order" open with this order already looked up.
      if (stored.phone) {
        try {
          localStorage.setItem("satwika-book-store-last-order", JSON.stringify({ number: order, phone: stored.phone }));
        } catch {
          /* storage unavailable */
        }
      }
    }
  }, [order]);

  const verified = data?.status === "paid_verified" || Boolean(data?.paymentId);

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      {verified ? (
        <CheckCircle2 className="mx-auto size-12 text-primary" strokeWidth={1.2} />
      ) : (
        <Clock3 className="mx-auto size-12 text-primary" strokeWidth={1.2} />
      )}
      <h1 className="mt-6 text-5xl">{verified ? "Thank you" : "Order received"}</h1>
      <p className="mt-4 text-muted-foreground">
        Your order {order && <strong className="text-foreground">{order}</strong>}{" "}
        {verified ? "is confirmed." : "is saved."}
        {data && verified && <> A confirmation is on its way to {data.email}.</>}
      </p>
      {data?.paymentMode === "cod_advance" && verified && (
        <div className="mt-6 space-y-2 text-left text-sm">
          <p className="font-serif text-2xl text-center">
            Advance paid: ₹{((data.advancePaise || 0) / 100).toLocaleString("en-IN")}
          </p>
          <p className="text-center">
            Pay the delivery person{" "}
            <strong>₹{((data.balanceDuePaise || 0) / 100).toLocaleString("en-IN")}</strong> in cash.
          </p>
          {data.confirmationMessage && <p className="text-muted-foreground">{data.confirmationMessage}</p>}
        </div>
      )}
      {data && data.paymentMode !== "cod_advance" && (
        <p className="mt-6 font-serif text-2xl">
          Total:{" "}
          {data.totalPaise != null
            ? `₹${(data.totalPaise / 100).toLocaleString("en-IN")}`
            : formatPrice(data.subtotalUsd + data.shippingUsd, data.currency, {
                [data.currency]: data.rate,
              } as Record<Currency, number>)}
        </p>
      )}
      {verified && (
        <p className="mt-4 text-sm text-muted-foreground">
          Track anytime at{" "}
          <Link to="/track" className="underline underline-offset-4">
            /track
          </Link>{" "}
          with your order number and phone
          {data?.phone ? ` (${data.phone})` : ""}.
        </p>
      )}

      <div className="mt-10 flex justify-center gap-3">
        <Button asChild variant="ink" size="lg">
          <Link to="/track">Track order</Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link to="/shop">Keep shopping</Link>
        </Button>
      </div>
    </div>
  );
}
