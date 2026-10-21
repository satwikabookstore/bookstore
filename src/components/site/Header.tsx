import { Link } from "@tanstack/react-router";
import { Menu, ShoppingBag, X } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/lib/cart";
import { CURRENCIES, useCurrency, type Currency } from "@/lib/currency";

const nav = [
  { to: "/shop", label: "Shop" },
  { to: "/about", label: "About" },
  { to: "/faq", label: "FAQ" },
  { to: "/contact", label: "Contact" },
] as const;

export function Header() {
  const { count, setOpen } = useCart();
  const { currency, setCurrency } = useCurrency();
  const [menu, setMenu] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div className="bg-ink py-2 text-center text-[0.68rem] tracking-[0.25em] text-ink-foreground uppercase">
        Free tracked shipping over $75 · 30-day returns
      </div>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 md:h-20 md:px-8">
        <div className="flex min-w-0 items-center gap-2 md:gap-3">
          <button className="shrink-0 md:hidden" aria-label="Open menu" onClick={() => setMenu(!menu)}>
            {menu ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Link to="/" className="flex min-w-0 items-center gap-2 md:gap-3">
            <img src="/favicon.png" alt="" className="size-9 shrink-0 rounded-full object-cover md:size-12" width={48} height={48} />
            <span className="truncate font-serif text-base tracking-[0.14em] sm:text-xl sm:tracking-[0.2em] md:text-2xl md:tracking-[0.25em]">SNACELACE</span>
          </Link>
        </div>
        <nav className="hidden items-center gap-8 md:flex">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="text-xs tracking-[0.2em] uppercase text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "text-foreground" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <select
            aria-label="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Currency)}
            className="cursor-pointer rounded-sm border bg-transparent px-2 py-1 text-xs tracking-wider"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button aria-label="Open cart" onClick={() => setOpen(true)} className="relative p-1">
            <ShoppingBag className="size-5" />
            {count > 0 && (
              <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[0.6rem] font-semibold text-primary-foreground">
                {count}
              </span>
            )}
          </button>
        </div>
      </div>
      {menu && (
        <nav className="flex flex-col border-t px-4 py-4 md:hidden">
          {[...nav, { to: "/track", label: "Track order" } as const].map((n) => (
            <Link key={n.to} to={n.to} onClick={() => setMenu(false)} className="py-3 text-sm tracking-[0.2em] uppercase">
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
