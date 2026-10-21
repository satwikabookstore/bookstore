import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { FREE_SHIPPING_USD, type Product } from "@/lib/products";
import { useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn("size-3.5", i <= Math.round(rating) ? "fill-primary text-primary" : "text-border")} />
      ))}
    </span>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { format } = useCurrency();
  return (
    <Link to="/products/$slug" params={{ slug: product.slug }} className="group block">
      <div className="relative aspect-square overflow-hidden bg-muted">
        <img src={product.images[0]} alt={product.name} loading="lazy" width={1024} height={1024}
          className="size-full object-cover transition-transform duration-700 group-hover:scale-105" />
        {product.images[1] && (
          <img src={product.images[1]} alt="" loading="lazy" width={1024} height={1024}
            className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100" />
        )}
      </div>
      <div className="mt-4 space-y-1 text-center">
        <h3 className="text-xl">{product.name}</h3>
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Stars rating={product.rating} /> ({product.reviews.length})
        </div>
        <p className="text-sm tracking-wider">{format(product.priceUsd)}</p>
      </div>
    </Link>
  );
}

export function FreeShippingBar({ subtotalUsd }: { subtotalUsd: number }) {
  const { format } = useCurrency();
  const left = FREE_SHIPPING_USD - subtotalUsd;
  const pct = Math.min(100, (subtotalUsd / FREE_SHIPPING_USD) * 100);
  return (
    <div className="space-y-2">
      <p className="text-xs">
        {left > 0 ? <>You're <strong>{format(left)}</strong> away from free shipping</> : <>You've unlocked <strong>free tracked shipping</strong></>}
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-gradient-gold transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-16 pb-10 text-center">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="mt-3 text-4xl md:text-6xl">{title}</h1>
      {children && <div className="mt-4 text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 leading-relaxed text-foreground/85 [&_h2]:mt-10 [&_h2]:text-3xl [&_h2]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
      {children}
    </div>
  );
}

export function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => { if (!localStorage.getItem("snacelace-cookies")) setShow(true); }, []);
  if (!show) return null;
  const decide = (v: string) => { localStorage.setItem("snacelace-cookies", v); setShow(false); };
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-sm border bg-card p-5 shadow-soft md:inset-x-auto md:left-6">
      <p className="text-sm">We use essential cookies to run the store and optional ones to improve it. See our <Link to="/privacy" className="underline">privacy policy</Link>.</p>
      <div className="mt-4 flex gap-2">
        <button onClick={() => decide("all")} className="bg-foreground px-4 py-2 text-xs tracking-widest text-background uppercase">Accept</button>
        <button onClick={() => decide("essential")} className="border px-4 py-2 text-xs tracking-widest uppercase">Essential only</button>
      </div>
    </div>
  );
}
