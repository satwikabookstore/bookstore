import { Link } from "@tanstack/react-router";
import { Minus, Plus, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart, type CartLine } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { useCatalog } from "@/lib/catalog";
import { FreeShippingBar } from "./bits";

export function CartLineRow({ line }: { line: CartLine }) {
  const { updateQty, remove } = useCart();
  const { format } = useCurrency();
  const { getProduct } = useCatalog();
  const p = getProduct(line.slug);
  if (!p) return null;
  return (
    <div className="flex gap-4 py-4">
      <img src={p.images[0]} alt={p.name} className="size-20 object-cover" loading="lazy" width={80} height={80} />
      <div className="flex-1 space-y-1">
        <div className="flex justify-between gap-2">
          <p className="font-serif text-lg leading-tight">{p.name}</p>
          <button aria-label="Remove" onClick={() => remove(line.id)}><X className="size-4 text-muted-foreground" /></button>
        </div>
        <p className="text-xs text-muted-foreground capitalize">{line.finish} · {line.style} · {line.length}</p>
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center border">
            <button aria-label="Decrease" className="p-1.5" onClick={() => updateQty(line.id, line.qty - 1)}><Minus className="size-3" /></button>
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
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent className="flex w-full flex-col bg-background sm:max-w-md">
        <SheetHeader><SheetTitle className="font-serif text-2xl font-normal">Your bag</SheetTitle></SheetHeader>
        <div className="px-4"><FreeShippingBar subtotalUsd={subtotalUsd} /></div>
        <div className="flex-1 divide-y overflow-y-auto px-4">
          {lines.length === 0 ? <p className="py-10 text-center text-muted-foreground">Your bag is empty.</p> : lines.map((l) => <CartLineRow key={l.id} line={l} />)}
        </div>
        {lines.length > 0 && (
          <div className="space-y-3 border-t p-4">
            <div className="flex justify-between"><span>Subtotal</span><span>{format(subtotalUsd)}</span></div>
            <Button asChild variant="gold" size="lg" className="w-full" onClick={() => setOpen(false)}><Link to="/checkout">Checkout</Link></Button>
            <Button asChild variant="outline" size="lg" className="w-full" onClick={() => setOpen(false)}><Link to="/cart">View cart</Link></Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
