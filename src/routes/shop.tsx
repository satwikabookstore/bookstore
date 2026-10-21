import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageHeader, ProductCard } from "@/components/site/bits";
import { useCatalog } from "@/lib/catalog";
import { categoryLabels, type Category, type Finish } from "@/lib/products";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shop")({
  head: () => ({
    meta: [
      { title: "Shop all necklaces — Snacelace" },
      { name: "description", content: "Browse serpent pendants, chains, chokers and layered necklaces in gold and silver." },
      { property: "og:title", content: "Shop all necklaces — Snacelace" },
      { property: "og:description", content: "Serpent pendants, chains, chokers and layered necklaces." },
    ],
  }),
  component: Shop,
});

const priceRanges = [
  { id: "all", label: "Any price", min: 0, max: Infinity },
  { id: "u80", label: "Under $80", min: 0, max: 80 },
  { id: "80-100", label: "$80 – $100", min: 80, max: 100 },
  { id: "o100", label: "Over $100", min: 100, max: Infinity },
];

function Shop() {
  const { products, loading, error } = useCatalog();
  const [cat, setCat] = useState<Category | "all">("all");
  const [finish, setFinish] = useState<Finish | "all">("all");
  const [price, setPrice] = useState("all");
  const [sort, setSort] = useState("featured");

  const list = useMemo(() => {
    const r = priceRanges.find((p) => p.id === price)!;
    const out = products.filter(
      (p) =>
        (cat === "all" || p.category === cat) &&
        (finish === "all" || p.finishes.includes(finish)) &&
        p.priceUsd >= r.min &&
        p.priceUsd < r.max,
    );
    if (sort === "low") out.sort((a, b) => a.priceUsd - b.priceUsd);
    if (sort === "high") out.sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === "rating") out.sort((a, b) => b.rating - a.rating);
    return out;
  }, [products, cat, finish, price, sort]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-24 text-center text-muted-foreground md:px-8">
        Loading products…
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-24 text-center text-destructive md:px-8">
        {error}. Is the API running on port 5000?
      </div>
    );
  }

  const chip = (active: boolean) => cn("border px-4 py-2 text-xs tracking-wider uppercase transition-colors", active ? "border-foreground bg-foreground text-background" : "hover:border-foreground");

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8">
      <PageHeader eyebrow="The collection" title="All necklaces" />
      <div className="flex flex-col gap-4 border-y py-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          <button className={chip(cat === "all")} onClick={() => setCat("all")}>All</button>
          {(Object.keys(categoryLabels) as Category[]).map((c) => (
            <button key={c} className={chip(cat === c)} onClick={() => setCat(c)}>{categoryLabels[c]}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <select aria-label="Finish" value={finish} onChange={(e) => setFinish(e.target.value as Finish | "all")} className="border bg-card px-3 py-2">
            <option value="all">All finishes</option><option value="gold">Gold</option><option value="silver">Silver</option>
          </select>
          <select aria-label="Price" value={price} onChange={(e) => setPrice(e.target.value)} className="border bg-card px-3 py-2">
            {priceRanges.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className="border bg-card px-3 py-2">
            <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="rating">Top rated</option>
          </select>
        </div>
      </div>
      <p className="py-6 text-xs text-muted-foreground">{list.length} pieces</p>
      {list.length === 0 ? <p className="py-20 text-center text-muted-foreground">No pieces match these filters.</p> : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3">{list.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
      )}
    </div>
  );
}
