import { Link } from "@tanstack/react-router";
import { Heart, Menu, PackageSearch, Search, ShoppingCart, UserRound, X } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/lib/cart";
import { useCatalog } from "@/lib/catalog";
import { useWishlist } from "@/lib/wishlist";
import { GoogleLanguageSwitcher } from "@/components/site/GoogleLanguageSwitcher";

export function Header() {
  const { count, setOpen } = useCart();
  const { categories } = useCatalog();
  const wishlist = useWishlist();
  const [menuOpen, setMenuOpen] = useState(false);
  const activeCategories = categories.filter((category) => category.active !== false).slice(0, 7);

  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 shadow-[0_6px_30px_-24px_rgba(59,24,6,.6)] backdrop-blur-xl">
      <div className="bg-primary py-2 text-center text-xs font-semibold text-primary-foreground">
        Free delivery on all orders <span className="mx-2 opacity-40">•</span> Secure payments <span className="mx-2 opacity-40">•</span> Books delivered across India
      </div>

      <div className="mx-auto flex h-[4.6rem] max-w-7xl items-center gap-3 px-4 lg:gap-7 lg:px-8">
        <button
          type="button"
          className="rounded-lg p-2 hover:bg-secondary lg:hidden"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>

        <Link to="/" className="flex shrink-0 items-center" aria-label="Satwika Book Store home">
          <img src="/satwika-wordmark.svg" alt="Satwika Book Store" className="h-11 w-auto sm:h-12" />
        </Link>

        <form action="/shop" method="get" className="relative hidden min-w-0 flex-1 md:block">
          <label htmlFor="site-search" className="sr-only">Search books</label>
          <input
            id="site-search"
            type="search"
            name="q"
            placeholder="Search books, authors, publishers or ISBN"
            className="h-12 w-full rounded-xl border bg-secondary/50 pl-4 pr-12 text-sm outline-none transition focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10"
          />
          <button type="submit" aria-label="Search" className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Search className="size-4" />
          </button>
        </form>

        <Link to="/track" className="hidden items-center gap-2 rounded-xl px-2 py-2 text-sm font-bold text-slate-700 hover:bg-secondary xl:flex">
          <PackageSearch className="size-5 text-primary" />
          <span className="leading-tight"><span className="block text-[0.68rem] font-medium text-muted-foreground">Your orders</span>Track order</span>
        </Link>

        <GoogleLanguageSwitcher className="hidden lg:flex" />

        <Link to="/wishlist" className="relative hidden rounded-xl p-2.5 text-slate-700 hover:bg-secondary sm:block" aria-label={`Wishlist with ${wishlist.count} books`}>
          <Heart className="size-5" />
          {wishlist.count > 0 && <span className="absolute right-0 top-0 flex size-4 items-center justify-center rounded-full bg-amber-300 text-[0.6rem] font-black text-[#2b1207]">{wishlist.count}</span>}
        </Link>
        <Link to="/account" className="hidden rounded-xl p-2.5 text-slate-700 hover:bg-secondary sm:block" aria-label="Account"><UserRound className="size-5" /></Link>

        <button
          type="button"
          aria-label={`Open cart with ${count} items`}
          onClick={() => setOpen(true)}
          className="relative ml-auto flex items-center gap-2 rounded-xl bg-slate-950 px-3.5 py-2.5 text-white transition hover:bg-primary"
        >
          <ShoppingCart className="size-5" />
          <span className="hidden text-sm font-bold sm:inline">Cart</span>
          {count > 0 && (
            <span className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-amber-300 text-[0.65rem] font-black text-[#2b1207] ring-2 ring-white">
              {count}
            </span>
          )}
        </button>
      </div>

      <nav className="hidden border-t lg:block" aria-label="Book categories">
        <div className="mx-auto flex h-11 max-w-7xl items-center gap-7 overflow-hidden px-8 text-sm font-semibold text-slate-700">
          <Link to="/shop" className="font-extrabold text-primary">All books</Link>
          <a href="/shop?sort=rating" className="whitespace-nowrap transition hover:text-primary">Best sellers</a>
          {activeCategories.map((category) => (
            <a key={category.id} href={`/shop?category=${encodeURIComponent(category.slug)}`} className="whitespace-nowrap transition hover:text-primary">
              {category.name}
            </a>
          ))}
          <Link to="/about" className="ml-auto whitespace-nowrap hover:text-primary">About us</Link>
          <Link to="/contact" className="whitespace-nowrap hover:text-primary">Contact</Link>
        </div>
      </nav>

      {menuOpen && (
        <div className="border-t bg-white px-4 pb-5 pt-4 lg:hidden">
          <form action="/shop" method="get" className="relative md:hidden">
            <input
              type="search"
              name="q"
              placeholder="Search books or authors"
              className="h-12 w-full rounded-xl border bg-secondary/50 pl-4 pr-11 text-sm outline-none focus:border-primary"
            />
            <button type="submit" aria-label="Search" className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-lg bg-primary text-white">
              <Search className="size-4" />
            </button>
          </form>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <GoogleLanguageSwitcher className="mobile col-span-2 flex rounded-xl border bg-secondary/40 px-3 py-2" />
            <Link to="/shop" onClick={() => setMenuOpen(false)} className="rounded-xl bg-primary px-3 py-3 text-sm font-bold text-white">All books</Link>
            <Link to="/track" onClick={() => setMenuOpen(false)} className="rounded-xl bg-secondary px-3 py-3 text-sm font-bold">Track order</Link>
            <Link to="/wishlist" onClick={() => setMenuOpen(false)} className="rounded-xl border px-3 py-3 text-sm font-semibold">Wishlist ({wishlist.count})</Link>
            <Link to="/account" onClick={() => setMenuOpen(false)} className="rounded-xl border px-3 py-3 text-sm font-semibold">Login / account</Link>
            {activeCategories.map((category) => (
              <a key={category.id} href={`/shop?category=${encodeURIComponent(category.slug)}`} onClick={() => setMenuOpen(false)} className="rounded-xl border px-3 py-3 text-sm font-semibold">
                {category.name}
              </a>
            ))}
            <Link to="/about" onClick={() => setMenuOpen(false)} className="rounded-xl border px-3 py-3 text-sm font-semibold">About us</Link>
            <Link to="/contact" onClick={() => setMenuOpen(false)} className="rounded-xl border px-3 py-3 text-sm font-semibold">Contact</Link>
          </div>
        </div>
      )}
    </header>
  );
}
