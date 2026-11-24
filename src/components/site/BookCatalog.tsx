import { BookOpen, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ProductCard } from "./bits";
import { useCatalog } from "@/lib/catalog";
import { cn } from "@/lib/utils";

type BookCatalogProps = {
  initialCategory?: string;
  initialQuery?: string;
  initialSort?: string;
  syncUrl?: boolean;
  heading?: string;
};

export function BookCatalog({
  initialCategory = "all",
  initialQuery = "",
  initialSort = "featured",
  syncUrl = false,
  heading = "Browse our books",
}: BookCatalogProps) {
  const { products, categories, loading, error, refresh } = useCatalog();
  const [category, setCategory] = useState(initialCategory || "all");
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState(initialSort);

  useEffect(() => setCategory(initialCategory || "all"), [initialCategory]);
  useEffect(() => setQuery(initialQuery), [initialQuery]);
  useEffect(() => setSort(initialSort), [initialSort]);

  useEffect(() => {
    if (!syncUrl || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (category === "all") url.searchParams.delete("category");
    else url.searchParams.set("category", category);
    if (query.trim()) url.searchParams.set("q", query.trim());
    else url.searchParams.delete("q");
    if (sort !== "featured") url.searchParams.set("sort", sort);
    else url.searchParams.delete("sort");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [category, query, sort, syncUrl]);

  const activeCategories = useMemo(
    () => categories.filter((item) => item.active !== false).sort((a, b) => a.sort_order - b.sort_order),
    [categories],
  );

  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = products.filter((product) => {
      if (product.active === false) return false;
      if (category !== "all" && product.category !== category) return false;
      if (!needle) return true;
      return [product.name, product.author, product.publisher, product.isbn, product.language]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    return [...filtered].sort((a, b) => {
      if (sort === "low") return a.price_paise - b.price_paise;
      if (sort === "high") return b.price_paise - a.price_paise;
      if (sort === "title") return a.name.localeCompare(b.name);
      if (sort === "rating") return b.rating - a.rating;
      return Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    });
  }, [products, category, query, sort]);

  const activeName = category === "all"
    ? "All books"
    : activeCategories.find((item) => item.slug === category)?.name || "Books";

  return (
    <section id="shop" className="scroll-mt-44">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Our collection</p>
          <h2 className="mt-2 text-3xl font-bold text-slate-950 md:text-4xl">{heading}</h2>
        </div>
        <label className="relative block w-full sm:max-w-sm">
          <span className="sr-only">Search books</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title, author or ISBN"
            className="h-12 w-full rounded-xl border bg-white pl-11 pr-4 text-sm shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </label>
      </div>

      <div className="-mx-4 mt-8 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max gap-2">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={categoryChip(category === "all")}
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-current/10">
              <BookOpen className="size-4" />
            </span>
            All
          </button>
          {activeCategories.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setCategory(item.slug)}
              className={categoryChip(category === item.slug)}
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-current/10 text-xs font-extrabold">
                {item.name.slice(0, 1).toUpperCase()}
              </span>
              {item.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y py-4">
        <p className="text-sm font-semibold text-slate-700">
          {activeName} <span className="font-normal text-muted-foreground">({list.length} items)</span>
        </p>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <SlidersHorizontal className="size-4" />
          <span className="sr-only sm:not-sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="h-10 rounded-lg border bg-white px-3 pr-9 text-sm font-semibold text-foreground outline-none focus:border-primary"
          >
            <option value="featured">Featured</option>
            <option value="low">Price: Low to high</option>
            <option value="high">Price: High to low</option>
            <option value="rating">Top rated</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 pt-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className="animate-pulse rounded-2xl border bg-card p-3">
              <div className="aspect-[3/4] rounded-xl bg-muted" />
              <div className="mt-4 h-4 w-3/4 rounded bg-muted" />
              <div className="mt-2 h-4 w-full rounded bg-muted" />
              <div className="mt-5 h-10 rounded-xl bg-muted" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="my-10 rounded-2xl border border-red-200 bg-red-50 p-8 text-center" role="alert">
          <p className="text-sm text-red-700">{error}</p>
          <button type="button" onClick={() => void refresh()} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
            Try again
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="my-10 rounded-2xl border border-dashed bg-secondary/50 p-12 text-center">
          <BookOpen className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-bold">No books found</p>
          <p className="mt-1 text-sm text-muted-foreground">Try another category or a shorter search.</p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setQuery("");
            }}
            className="mt-4 text-sm font-bold text-primary underline underline-offset-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 pt-7 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
          {list.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      )}
    </section>
  );
}

function categoryChip(active: boolean) {
  return cn(
    "flex h-12 items-center gap-2 rounded-full border px-3.5 text-sm font-bold transition",
    active
      ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/15"
      : "border-border bg-white text-slate-700 hover:border-primary/50 hover:text-primary",
  );
}
