import { Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, Minus, Plus, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart, type CartLine } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { useCatalog } from "@/lib/catalog";
import { CUSTOMER_LOGIN_REQUIRED, useCustomerAuth } from "@/lib/customer-auth";
import { FreeShippingBar } from "./bits";

export function CartLineRow({ line }: { line: CartLine }) {
  const { updateQty, remove } = useCart();
  const { format } = useCurrency();
  const { getProduct } = useCatalog();
  const p = getProduct(line.slug);
  if (!p) return null;
  return (
    <div className="flex gap-4 py-4">
      <img src={p.images[0]} alt={`${p.name} cover`} className="h-24 w-[4.5rem] rounded-lg object-cover shadow-sm" loading="lazy" width={72} height={96} />
      <div className="flex-1 space-y-1">
        <div className="flex justify-between gap-2">
          <p className="text-sm font-bold leading-snug">{p.name}</p>
          <button aria-label="Remove" onClick={() => remove(line.id)}><X className="size-4 text-muted-foreground" /></button>
        </div>
        <p className="text-xs text-muted-foreground">{p.author || p.publisher || "Satwika Book Store"}</p>
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center rounded-lg border">
            <button aria-label="Decrease" className="p-1.5" onClick={() => line.qty === 1 ? remove(line.id) : updateQty(line.id, line.qty - 1)}><Minus className="size-3" /></button>
            <span className="w-7 text-center text-sm">{line.qty}</span>
            <button aria-label="Increase" className="p-1.5" onClick={() => updateQty(line.id, line.qty + 1)}><Plus className="size-3" /></button>
          </div>
          <p className="text-sm">{format(p.priceUsd * line.qty)}</p>
        </div>
      </div>
    </div>
  );
}

export function CartDrawer() {
  const { open, setOpen, lines, subtotalUsd } = useCart();
  const { format } = useCurrency();
  const { requireLogin, session } = useCustomerAuth();
  const navigate = useNavigate();
  const goCheckout = () => {
    setOpen(false);
    requireLogin(() => void navigate({ to: "/checkout" }));
  };
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="flex w-full flex-col bg-background sm:max-w-md">
        <SheetHeader><SheetTitle className="flex items-center gap-2 text-xl font-bold"><BookOpen className="size-5 text-primary" /> Your cart</SheetTitle></SheetHeader>
        <div className="px-4"><FreeShippingBar subtotalUsd={subtotalUsd} /></div>
        <div className="flex-1 divide-y overflow-y-auto px-4">
          {lines.length === 0 ? <div className="py-14 text-center"><BookOpen className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-semibold">Your cart is empty.</p><p className="mt-1 text-sm text-muted-foreground">Add a book and start a new chapter.</p></div> : lines.map((l) => <CartLineRow key={l.id} line={l} />)}
        </div>
        {lines.length > 0 && (
          <div className="space-y-3 border-t p-4">
            <div className="flex justify-between"><span>Subtotal</span><span>{format(subtotalUsd)}</span></div>
            <Button variant="gold" size="lg" className="w-full" onClick={goCheckout}>{session || !CUSTOMER_LOGIN_REQUIRED ? "Proceed to checkout" : "Login to continue"}</Button>
            <Button asChild variant="outline" size="lg" className="w-full" onClick={() => setOpen(false)}><Link to="/cart">View cart</Link></Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
