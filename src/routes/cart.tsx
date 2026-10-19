import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FreeShippingBar, PageHeader } from "@/components/site/bits";
import { CartLineRow } from "@/components/site/CartDrawer";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your bag — Snacelace" },
      { name: "description", content: "Review the necklaces in your bag." },
      { property: "og:title", content: "Your bag — Snacelace" },
      { property: "og:description", content: "Review the necklaces in your bag." },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { lines, subtotalUsd } = useCart();
  const { format } = useCurrency();
  return (
    <div className="mx-auto max-w-5xl px-4">
      <PageHeader title="Your bag" />
      {lines.length === 0 ? (
        <div className="text-center"><p className="text-muted-foreground">Your bag is empty.</p><Button asChild variant="ink" size="lg" className="mt-6"><Link to="/shop">Shop now</Link></Button></div>
      ) : (
        <div className="grid gap-10 md:grid-cols-[1fr_320px]">
          <div className="divide-y border-y">{lines.map((l) => <CartLineRow key={l.id} line={l} />)}</div>
          <aside className="h-fit space-y-4 bg-secondary p-6">
            <FreeShippingBar subtotalUsd={subtotalUsd} />
            <div className="flex justify-between border-t pt-4"><span>Subtotal</span><span>{format(subtotalUsd)}</span></div>
            <p className="text-xs text-muted-foreground">Shipping and taxes calculated at checkout.</p>
            <Button asChild variant="gold" size="lg" className="w-full"><Link to="/checkout">Checkout</Link></Button>
          </aside>
        </div>
      )}
    </div>
  );
}
