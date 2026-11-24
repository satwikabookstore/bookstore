import { Link } from "@tanstack/react-router";
import { BadgeCheck, Heart, ShoppingCart, Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { FREE_SHIPPING_USD, type Product } from "@/lib/products";
import { useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { useWishlist } from "@/lib/wishlist";

export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={cn(
            "size-3.5",
            value <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "fill-transparent text-border",
          )}
        />
      ))}
    </span>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { format } = useCurrency();
  const { add, setOpen } = useCart();
  const wishlist = useWishlist();
  const discount = product.mrp_paise > product.price_paise
    ? Math.round(((product.mrp_paise - product.price_paise) / product.mrp_paise) * 100)
    : 0;

  const quickAdd = () => {
    add({ slug: product.slug, qty: 1 });
    toast.success(`${product.name} added to cart`);
    setOpen(true);
  };

  return (
    <article className="group flex h-full flex-col rounded-2xl border bg-card p-2.5 shadow-[0_12px_40px_-30px_rgba(16,22,71,.45)] transition hover:-translate-y-1 hover:shadow-[0_20px_50px_-28px_rgba(16,22,71,.5)] sm:p-3">
      <div className="relative">
        <Link
          to="/products/$slug"
          params={{ slug: product.slug }}
          className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-secondary"
        >
          <img
            src={product.images[0]}
            alt={`${product.name} book cover`}
            loading="lazy"
            width={720}
            height={960}
            className="size-full object-cover transition duration-500 group-hover:scale-[1.025]"
          />
          {discount > 0 && (
            <span className="absolute left-2 top-2 rounded-full bg-amber-300 px-2.5 py-1 text-[0.7rem] font-extrabold text-[#2b1207] shadow-sm">
              {discount}% OFF
            </span>
          )}
          {product.stock <= 0 && (
            <span className="absolute inset-x-3 bottom-3 rounded-lg bg-white/95 px-3 py-2 text-center text-xs font-bold text-slate-700">
              Out of stock
            </span>
          )}
        </Link>
        <button
          type="button"
          aria-label={wishlist.has(product.slug) ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          onClick={() => {
            wishlist.toggle(product.slug);
            toast.success(wishlist.has(product.slug) ? "Removed from wishlist" : "Saved to wishlist");
          }}
          className="absolute right-2 top-2 z-10 flex size-9 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow-md transition hover:text-primary"
        >
          <Heart className={cn("size-4", wishlist.has(product.slug) && "fill-primary text-primary")} />
        </button>
      </div>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
        <p className="line-clamp-1 text-xs font-semibold text-primary">
          {product.author || product.publisher || "Satwika Book Store"}
        </p>
        <Link to="/products/$slug" params={{ slug: product.slug }} className="mt-1 block">
          <h3 className="line-clamp-2 min-h-11 font-sans text-[0.95rem] font-bold leading-snug text-slate-900 sm:text-base">
            {product.name}
          </h3>
        </Link>
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Stars rating={product.rating} />
          <span>{product.rating.toFixed(1)}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-lg font-extrabold text-slate-950">{format(product.priceUsd)}</span>
          {discount > 0 && (
            <span className="text-xs text-muted-foreground line-through">{format(product.mrpUsd)}</span>
          )}
        </div>
        <button
          type="button"
          disabled={product.stock <= 0}
          onClick={quickAdd}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-primary text-sm font-bold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:border-muted disabled:bg-muted disabled:text-muted-foreground"
        >
          <ShoppingCart className="size-4" />
          {product.stock > 0 ? "Add +" : "Unavailable"}
        </button>
      </div>
    </article>
  );
}

/** Shipping is not charged at checkout (the store ships manually), so the free-shipping progress bar is hidden. */
const FREE_SHIPPING_ENABLED = true;

export function FreeShippingBar({ subtotalUsd }: { subtotalUsd: number }) {
  const { format } = useCurrency();
  if (FREE_SHIPPING_ENABLED) return null;
  const left = FREE_SHIPPING_USD - subtotalUsd;
  const pct = Math.min(100, (subtotalUsd / FREE_SHIPPING_USD) * 100);
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {left > 0 ? (
          <>Add <strong>{format(left)}</strong> more for free delivery</>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <BadgeCheck className="size-4" /> Free delivery unlocked
          </span>
        )}
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-14 text-center">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="mt-3 text-4xl font-bold text-slate-950 md:text-5xl">{title}</h1>
      {children && <div className="mt-4 text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 leading-7 text-foreground/85 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
      {children}
    </div>
  );
}

export function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem("satwika-book-store-cookies")) setShow(true);
  }, []);
  if (!show) return null;
  const decide = (value: string) => {
    localStorage.setItem("satwika-book-store-cookies", value);
    setShow(false);
  };
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-2xl border bg-card p-5 shadow-2xl md:inset-x-auto md:left-6">
      <p className="text-sm leading-6">
        We use essential cookies to run the store and optional ones to improve it. Read our{" "}
        <Link to="/privacy" className="font-semibold underline">privacy policy</Link>.
      </p>
      <div className="mt-4 flex gap-2">
        <button onClick={() => decide("all")} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Accept</button>
        <button onClick={() => decide("essential")} className="rounded-lg border px-4 py-2 text-sm font-bold">Essential only</button>
      </div>
    </div>
  );
}
