import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FreeShippingBar, PageHeader } from "@/components/site/bits";
import { CartLineRow } from "@/components/site/CartDrawer";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { CUSTOMER_LOGIN_REQUIRED, useCustomerAuth } from "@/lib/customer-auth";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your cart — Satwika Book Store" },
      { name: "description", content: "Review the books in your cart." },
      { property: "og:title", content: "Your cart — Satwika Book Store" },
      { property: "og:description", content: "Review the books in your cart." },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { lines, subtotalUsd } = useCart();
  const { format } = useCurrency();
  const { requireLogin, session } = useCustomerAuth();
  const navigate = useNavigate();
  const goCheckout = () => requireLogin(() => void navigate({ to: "/checkout" }));
  return (
    <div className="mx-auto max-w-5xl px-4">
      <PageHeader eyebrow="Almost there" title="Your cart" />
      {lines.length === 0 ? (
        <div className="text-center"><p className="text-muted-foreground">Your cart is empty.</p><Button asChild variant="ink" size="lg" className="mt-6"><Link to="/shop">Browse books</Link></Button></div>
      ) : (
        <div className="grid gap-10 md:grid-cols-[1fr_320px]">
          <div className="divide-y border-y">{lines.map((l) => <CartLineRow key={l.id} line={l} />)}</div>
          <aside className="h-fit space-y-4 rounded-2xl border bg-secondary/50 p-6">
            <FreeShippingBar subtotalUsd={subtotalUsd} />
            <div className="flex justify-between border-t pt-4"><span>Subtotal</span><span>{format(subtotalUsd)}</span></div>
            <p className="text-xs text-muted-foreground">Shipping and taxes calculated at checkout.</p>
            <Button variant="gold" size="lg" className="w-full" onClick={goCheckout}>{session || !CUSTOMER_LOGIN_REQUIRED ? "Proceed to checkout" : "Login to continue"}</Button>
          </aside>
        </div>
      )}
    </div>
  );
}
