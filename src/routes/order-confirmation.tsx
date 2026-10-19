import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { formatPrice, type Currency } from "@/lib/currency";

export const Route = createFileRoute("/order-confirmation")({
  validateSearch: z.object({ order: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Order confirmed — Snacelace" },
      { name: "description", content: "Thank you for your Snacelace order." },
      { property: "og:title", content: "Order confirmed — Snacelace" },
      { property: "og:description", content: "Thank you for your Snacelace order." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Confirmation,
});

interface StoredOrder { number: string; email: string; subtotalUsd: number; shippingUsd: number; currency: Currency; rate: number }

function Confirmation() {
  const { order } = Route.useSearch();
  const [data, setData] = useState<StoredOrder | null>(null);
  useEffect(() => {
    if (order) { const raw = localStorage.getItem(`snacelace-order-${order}`); if (raw) setData(JSON.parse(raw)); }
  }, [order]);
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <CheckCircle2 className="mx-auto size-12 text-primary" strokeWidth={1.2} />
      <h1 className="mt-6 text-5xl">Thank you</h1>
      <p className="mt-4 text-muted-foreground">Your order {order && <strong className="text-foreground">{order}</strong>} is confirmed.{data && <> A confirmation is on its way to {data.email}.</>}</p>
      {data && (
        <p className="mt-6 font-serif text-2xl">Total paid: {formatPrice(data.subtotalUsd + data.shippingUsd, data.currency, { [data.currency]: data.rate } as Record<Currency, number>)}</p>
      )}
      <div className="mt-10 flex justify-center gap-3">
        <Button asChild variant="ink" size="lg"><Link to="/track-order">Track order</Link></Button>
        <Button asChild variant="outline" size="lg"><Link to="/shop">Keep shopping</Link></Button>
      </div>
    </div>
  );
}
