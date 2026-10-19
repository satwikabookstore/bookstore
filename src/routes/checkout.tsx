import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { PaymentIcons } from "@/components/site/PaymentIcons";
import { useCart } from "@/lib/cart";
import { FALLBACK_RATES, useCurrency } from "@/lib/currency";
import { FREE_SHIPPING_USD, getProduct } from "@/lib/products";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Secure checkout — Snacelace" },
      { name: "description", content: "Complete your Snacelace order securely." },
      { property: "og:title", content: "Secure checkout — Snacelace" },
      { property: "og:description", content: "Complete your Snacelace order securely." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Checkout,
});

const schema = z.object({
  email: z.string().trim().email("Enter a valid email").max(255),
  name: z.string().trim().min(1, "Full name is required").max(100),
  address: z.string().trim().min(3, "Address is required").max(200),
  city: z.string().trim().min(1, "City is required").max(80),
  postal: z.string().trim().min(2, "Postal code is required").max(20),
  country: z.string().trim().min(2, "Country is required").max(60),
});

// Placeholder methods — replaced by the configurable payment layer in a later phase.
const methods = [
  { id: "card", label: "Credit / debit card" },
  { id: "wallet", label: "Apple Pay / Google Pay" },
  { id: "paypal", label: "PayPal" },
];

function Checkout() {
  const { lines, subtotalUsd, clear } = useCart();
  const { format, currency } = useCurrency();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", name: "", address: "", city: "", postal: "", country: "" });
  const [method, setMethod] = useState("card");
  const shippingUsd = subtotalUsd >= FREE_SHIPPING_USD ? 0 : 8;

  if (lines.length === 0) {
    return <div className="py-32 text-center"><p className="text-muted-foreground">Your bag is empty.</p><Link to="/shop" className="mt-4 inline-block underline">Continue shopping</Link></div>;
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = schema.safeParse(form);
    if (!res.success) { toast.error(res.error.issues[0]?.message ?? "Please check the form"); return; }
    const order = {
      number: `SN-${Date.now().toString().slice(-6)}`,
      email: res.data.email,
      lines, subtotalUsd, shippingUsd, currency, rate: FALLBACK_RATES[currency], method,
      status: "paid (test mode)",
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem(`snacelace-order-${order.number}`, JSON.stringify(order));
    clear();
    navigate({ to: "/order-confirmation", search: { order: order.number } });
  };

  const field = (k: keyof typeof form, label: string, type = "text") => (
    <label className="block text-xs tracking-wider uppercase">{label}
      <input type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 h-11 w-full border bg-card px-3 text-sm normal-case tracking-normal" />
    </label>
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 md:grid-cols-[1fr_380px]">
      <form onSubmit={submit} className="space-y-8">
        <div className="flex items-center justify-between">
          <h1 className="text-4xl">Checkout</h1>
          <span className="flex items-center gap-1 text-xs text-success"><Lock className="size-3" /> Secure checkout</span>
        </div>
        <p className="rounded-sm border border-primary/40 bg-accent/40 p-3 text-xs">Test mode — no real payment will be taken.</p>
        <section className="space-y-4">
          <h2 className="text-2xl">Contact</h2>
          {field("email", "Email", "email")}
          <p className="text-xs text-muted-foreground">Checking out as a guest. No account needed.</p>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          <h2 className="text-2xl sm:col-span-2">Shipping address</h2>
          <div className="sm:col-span-2">{field("name", "Full name")}</div>
          <div className="sm:col-span-2">{field("address", "Address")}</div>
          {field("city", "City")}{field("postal", "Postal code")}
          <div className="sm:col-span-2">{field("country", "Country")}</div>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl">Payment</h2>
          {methods.map((m) => (
            <label key={m.id} className={cn("flex cursor-pointer items-center gap-3 border p-4 text-sm", method === m.id && "border-foreground")}>
              <input type="radio" name="method" checked={method === m.id} onChange={() => setMethod(m.id)} className="accent-primary" />{m.label}
            </label>
          ))}
        </section>
        <Button variant="gold" size="lg" type="submit" className="w-full">Place order · {format(subtotalUsd + shippingUsd)}</Button>
        <PaymentIcons />
      </form>
      <aside className="h-fit space-y-4 bg-secondary p-6">
        <h2 className="text-2xl">Order summary</h2>
        {lines.map((l) => {
          const p = getProduct(l.slug)!;
          return (
            <div key={l.id} className="flex gap-3 text-sm">
              <img src={p.images[0]} alt="" className="size-14 object-cover" width={56} height={56} />
              <div className="flex-1"><p>{p.name} × {l.qty}</p><p className="text-xs text-muted-foreground capitalize">{l.finish} · {l.length}</p></div>
              <p>{format(p.priceUsd * l.qty)}</p>
            </div>
          );
        })}
        <div className="space-y-1 border-t pt-4 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{format(subtotalUsd)}</span></div>
          <div className="flex justify-between"><span>Shipping</span><span>{shippingUsd === 0 ? "Free" : format(shippingUsd)}</span></div>
          <div className="flex justify-between pt-2 font-serif text-xl"><span>Total</span><span>{format(subtotalUsd + shippingUsd)}</span></div>
        </div>
      </aside>
    </div>
  );
}
