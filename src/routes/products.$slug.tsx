import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Minus, Plus, Play, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ProductCard, Stars } from "@/components/site/bits";
import { useCart } from "@/lib/cart";
import { useCatalog } from "@/lib/catalog";
import { useCurrency } from "@/lib/currency";
import type { Review } from "@/lib/products";
import { cn } from "@/lib/utils";

type MediaItem = { type: "image"; src: string } | { type: "video"; src: string };

export const Route = createFileRoute("/products/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug} — Snacelace` },
      { name: "description", content: "Serpent necklace from Snacelace." },
      { property: "og:title", content: `${params.slug} — Snacelace` },
    ],
  }),
  component: ProductPage,
});

function ProductPage() {
  const { slug } = Route.useParams();
  const { products, getProduct, loading } = useCatalog();
  const p = getProduct(slug);
  const { format } = useCurrency();
  const { add, setOpen } = useCart();
  const navigate = useNavigate();

  const [active, setActive] = useState(0);
  const [finish, setFinish] = useState("gold");
  const [style, setStyle] = useState("");
  const [length, setLength] = useState("");
  const [qty, setQty] = useState(1);
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    if (!p) return;
    setFinish(String(p.finishes[0] ?? "gold"));
    setStyle(p.styles[0] ?? "");
    setLength(p.lengths[0] ?? "");
    setReviews(p.reviews);
    setActive(0);
  }, [p]);

  if (loading) {
    return <div className="py-32 text-center text-muted-foreground">Loading…</div>;
  }
  if (!p) {
    return (
      <div className="py-32 text-center">
        <p className="text-muted-foreground">Product not found.</p>
        <Link to="/shop" className="mt-4 inline-block underline">
          Back to shop
        </Link>
      </div>
    );
  }

  const media: MediaItem[] = [
    ...p.images.map((src) => ({ type: "image" as const, src })),
    ...(p.videos ?? []).map((src) => ({ type: "video" as const, src })),
  ];
  const current = media[active] ?? media[0]!;
  const addToCart = () => add({ slug: p.slug, finish, style, length, qty });
  const related = products.filter((x) => x.slug !== p.slug).slice(0, 3);
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : p.rating;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-8">
      <nav className="mb-6 text-xs text-muted-foreground">
        <Link to="/shop">Shop</Link> / {p.name}
      </nav>
      {p.highlight && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-primary/30 bg-accent/40 px-4 py-3">
          <p className="text-sm">This is our highlight piece — see the full film showcase.</p>
          <Link to="/snakelace" className="text-sm tracking-wider uppercase underline underline-offset-4">
            View Snakelace page
          </Link>
        </div>
      )}
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col-reverse gap-3 md:flex-row">
          {media.length > 1 && (
            <div className="flex gap-3 md:flex-col">
              {media.map((item, i) => (
                <button
                  key={`${item.type}-${i}`}
                  type="button"
                  onClick={() => setActive(i)}
                  className={cn(
                    "relative size-16 overflow-hidden border-2 md:size-20",
                    i === active ? "border-primary" : "border-transparent",
                  )}
                >
                  {item.type === "image" ? (
                    <img src={item.src} alt="" className="size-full object-cover" loading="lazy" width={80} height={80} />
                  ) : (
                    <>
                      <video src={item.src} muted playsInline className="size-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-ink/35">
                        <Play className="size-3.5 fill-ink-foreground text-ink-foreground" />
                      </span>
                    </>
                  )}
                </button>
              ))}
            </div>
          )}
          <div className="relative aspect-square flex-1 overflow-hidden bg-secondary">
            {current.type === "image" ? (
              <img src={current.src} alt={p.name} className="size-full object-cover" />
            ) : (
              <video src={current.src} controls playsInline className="size-full object-cover" />
            )}
          </div>
        </div>

        <div>
          <h1 className="text-4xl md:text-5xl">{p.name}</h1>
          <p className="mt-2 text-muted-foreground">{p.tagline}</p>
          <div className="mt-4 flex items-center gap-2">
            <Stars rating={avg} />
            <span className="text-xs text-muted-foreground">
              {reviews.length ? `${reviews.length} reviews` : "New"}
            </span>
          </div>
          <p className="mt-6 font-serif text-3xl">{format(p.priceUsd)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
          </p>

          <div className="mt-8 space-y-4">
            <label className="block text-xs tracking-wider uppercase">
              Finish
              <select
                value={finish}
                onChange={(e) => setFinish(e.target.value)}
                className="mt-1 h-11 w-full border bg-card px-3 text-sm normal-case"
              >
                {p.finishes.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs tracking-wider uppercase">
              Style
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="mt-1 h-11 w-full border bg-card px-3 text-sm normal-case"
              >
                {p.styles.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs tracking-wider uppercase">
              Length
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="mt-1 h-11 w-full border bg-card px-3 text-sm normal-case"
              >
                {p.lengths.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-3">
              <div className="flex items-center border">
                <button aria-label="Decrease" className="p-3" onClick={() => setQty((q) => Math.max(1, q - 1))}>
                  <Minus className="size-3" />
                </button>
                <span className="w-8 text-center text-sm">{qty}</span>
                <button aria-label="Increase" className="p-3" onClick={() => setQty((q) => Math.min(10, q + 1))}>
                  <Plus className="size-3" />
                </button>
              </div>
              <Button
                variant="gold"
                size="lg"
                className="flex-1"
                disabled={p.stock < 1}
                onClick={() => {
                  addToCart();
                  setOpen(true);
                  toast.success("Added to bag");
                }}
              >
                Add to bag
              </Button>
            </div>
            <Button
              variant="ink"
              size="lg"
              className="w-full"
              disabled={p.stock < 1}
              onClick={() => {
                addToCart();
                void navigate({ to: "/checkout" });
              }}
            >
              Buy now
            </Button>
          </div>

          <div className="mt-8 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <ShieldCheck className="size-3.5" /> Secure checkout
            </span>
            <span className="flex items-center gap-1">
              <BadgeCheck className="size-3.5" /> 30-day returns
            </span>
          </div>

          <Accordion type="single" collapsible className="mt-10">
            <AccordionItem value="desc">
              <AccordionTrigger>Description</AccordionTrigger>
              <AccordionContent>{p.description}</AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20">
          <h2 className="mb-8 text-3xl">You may also like</h2>
          <div className="grid grid-cols-2 gap-5 md:grid-cols-3">
            {related.map((r) => (
              <ProductCard key={r.slug} product={r} />
            ))}
          </div>
        </section>
      )}

    </div>
  );
}
