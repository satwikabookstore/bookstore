import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Minus, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ProductCard, Stars } from "@/components/site/bits";
import { useCart } from "@/lib/cart";
import { useCurrency } from "@/lib/currency";
import { getProduct, products, type Review } from "@/lib/products";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/products/$slug")({
  loader: ({ params }) => {
    const product = getProduct(params.slug);
    if (!product) throw notFound();
    return { product };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.product;
    if (!p) return { meta: [{ title: "Unavailable — Snacelace" }, { name: "robots", content: "noindex" }] };
    return {
      meta: [
        { title: `${p.name} — Snacelace` },
        { name: "description", content: p.description },
        { property: "og:title", content: `${p.name} — Snacelace` },
        { property: "og:description", content: p.tagline },
        { property: "og:type", content: "product" },
      ],
    };
  },
  component: ProductPage,
});

function ProductPage() {
  const { product: p } = Route.useLoaderData();
  const { format } = useCurrency();
  const { add, setOpen } = useCart();
  const navigate = useNavigate();
  const [img, setImg] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [finish, setFinish] = useState(p.finishes[0] ?? "gold");
  const [style, setStyle] = useState(p.styles[0] ?? "");
  const [length, setLength] = useState(p.lengths[0] ?? "");
  const [qty, setQty] = useState(1);
  const [reviews, setReviews] = useState<Review[]>(p.reviews);

  const addToCart = () => add({ slug: p.slug, finish, style, length, qty });
  const related = products.filter((x) => x.slug !== p.slug).slice(0, 3);
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-8">
      <nav className="mb-6 text-xs text-muted-foreground"><Link to="/shop">Shop</Link> / {p.name}</nav>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col-reverse gap-3 md:flex-row">
          <div className="flex gap-3 md:flex-col">
            {p.images.map((src, i) => (
              <button key={i} onClick={() => setImg(i)} className={cn("size-16 overflow-hidden border-2 md:size-20", i === img ? "border-primary" : "border-transparent")}>
                <img src={src} alt="" className="size-full object-cover" loading="lazy" width={80} height={80} />
              </button>
            ))}
          </div>
          <div
            className="relative aspect-square flex-1 cursor-zoom-in overflow-hidden bg-muted"
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
            }}
            onMouseLeave={() => setZoom(null)}
          >
            <img src={p.images[img]} alt={p.name} width={1024} height={1024}
              className="size-full object-cover transition-transform duration-200"
              style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} />
          </div>
        </div>

        <div>
          <p className="eyebrow">{p.tagline}</p>
          <h1 className="mt-2 text-4xl md:text-5xl">{p.name}</h1>
          <a href="#reviews" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Stars rating={avg} /> {avg.toFixed(1)} · {reviews.length} reviews</a>
          <p className="mt-5 text-2xl">{format(p.priceUsd)}</p>
          <p className={cn("mt-2 text-xs", p.stock > 0 ? "text-success" : "text-destructive")}>{p.stock > 0 ? "● In stock — ships in 1–2 business days" : "Out of stock"}</p>
          <p className="mt-6 leading-relaxed text-foreground/80">{p.description}</p>

          <div className="mt-8 space-y-5">
            <Option label="Finish" values={p.finishes} value={finish} onChange={(v) => setFinish(v as typeof finish)} />
            <Option label="Style" values={p.styles} value={style} onChange={setStyle} />
            <Option label="Length" values={p.lengths} value={length} onChange={setLength} />
            <div>
              <p className="mb-2 text-xs tracking-widest uppercase">Quantity</p>
              <div className="inline-flex items-center border">
                <button aria-label="Decrease" className="p-3" onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="size-3" /></button>
                <span className="w-10 text-center">{qty}</span>
                <button aria-label="Increase" className="p-3" onClick={() => setQty(Math.min(10, qty + 1))}><Plus className="size-3" /></button>
              </div>
            </div>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <Button variant="ink" size="lg" disabled={p.stock === 0} onClick={() => { addToCart(); setOpen(true); }}>Add to bag</Button>
            <Button variant="gold" size="lg" disabled={p.stock === 0} onClick={() => { addToCart(); navigate({ to: "/checkout" }); }}>Buy now</Button>
          </div>

          <div className="mt-6 flex items-center gap-3 border border-primary/40 bg-accent/40 p-4">
            <ShieldCheck className="size-8 shrink-0 text-primary" strokeWidth={1.3} />
            <div><p className="font-serif text-lg">30-day money-back guarantee</p><p className="text-xs text-muted-foreground">Not in love? Return it within 30 days for a full refund.</p></div>
          </div>

          <ul className="mt-6 space-y-2 text-sm">
            {p.benefits.map((b) => <li key={b} className="flex gap-2"><span className="text-primary">✦</span>{b}</li>)}
          </ul>

          <Accordion type="multiple" className="mt-8 border-t">
            {([              ["Size & fit", "Lengths are measured end to end including clasp. 16\" sits at the collarbone, 18\" just below, 20\" mid-chest. Every chain includes a 2\" extender."],
              ["Care", "Waterproof and sweat-proof. Wipe with a soft cloth to restore shine. Avoid harsh chemicals and store in the pouch provided."],
              ["Shipping", "Free tracked shipping on orders over $75. Orders ship within 1–2 business days; delivery 3–7 days domestic, 7–14 international."],
              ["Returns", "Returns accepted within 30 days of delivery in original condition for a full refund."],
              ["Will it tarnish?", "Our PVD plating is bonded at a molecular level and built to resist tarnish with daily wear."],
              ["Is it safe for sensitive skin?", "Yes — nickel-free, lead-free and hypoallergenic."],
            ] as [string, string][]).map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger className="font-serif text-lg font-normal">{q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>

      <Reviews reviews={reviews} onAdd={(r) => setReviews([r, ...reviews])} />

      <section className="mt-24">
        <h2 className="mb-10 text-center text-4xl">You may also like</h2>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3">{related.map((r) => <ProductCard key={r.slug} product={r} />)}</div>
      </section>
    </div>
  );
}

function Option({ label, values, value, onChange }: { label: string; values: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-2 text-xs tracking-widest uppercase">{label}: <span className="text-muted-foreground capitalize">{value}</span></p>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <button key={v} onClick={() => onChange(v)} className={cn("border px-4 py-2 text-sm capitalize transition-colors", v === value ? "border-foreground bg-foreground text-background" : "hover:border-foreground")}>{v}</button>
        ))}
      </div>
    </div>
  );
}

const reviewSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  title: z.string().trim().min(1, "Title is required").max(100),
  body: z.string().trim().min(10, "Please write at least 10 characters").max(1000),
  rating: z.number().min(1).max(5),
});

function Reviews({ reviews, onAdd }: { reviews: Review[]; onAdd: (r: Review) => void }) {
  const [form, setForm] = useState({ name: "", title: "", body: "", rating: 5 });
  const [photo, setPhoto] = useState<string>();
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, c: reviews.filter((r) => r.rating === n).length }));

  return (
    <section id="reviews" className="mt-24 border-t pt-16">
      <h2 className="text-center text-4xl">Customer reviews</h2>
      <div className="mt-10 grid gap-12 lg:grid-cols-[300px_1fr]">
        <div>
          <p className="font-serif text-6xl">{avg.toFixed(1)}</p>
          <Stars rating={avg} />
          <p className="mt-1 text-xs text-muted-foreground">Based on {reviews.length} reviews</p>
          <div className="mt-6 space-y-2">
            {counts.map(({ n, c }) => (
              <div key={n} className="flex items-center gap-2 text-xs">
                <span className="w-3">{n}</span>
                <div className="h-1.5 flex-1 bg-muted"><div className="h-full bg-primary" style={{ width: `${(c / reviews.length) * 100}%` }} /></div>
                <span className="w-4 text-muted-foreground">{c}</span>
              </div>
            ))}
          </div>

          <form className="mt-10 space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const res = reviewSchema.safeParse(form);
            if (!res.success) { toast.error(res.error.issues[0]?.message ?? "Please check the form"); return; }
            onAdd({ id: crypto.randomUUID(), ...res.data, date: new Date().toISOString().slice(0, 10), verified: false, photo });
            setForm({ name: "", title: "", body: "", rating: 5 }); setPhoto(undefined);
            toast.success("Thanks! Your review will appear after moderation.");
          }}>
            <p className="font-serif text-xl">Write a review</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button type="button" key={n} aria-label={`${n} stars`} onClick={() => setForm({ ...form, rating: n })} className={cn("text-xl", n <= form.rating ? "text-primary" : "text-border")}>★</button>
              ))}
            </div>
            <input className="h-10 w-full border bg-card px-3 text-sm" placeholder="Your name" maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="h-10 w-full border bg-card px-3 text-sm" placeholder="Review title" maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <textarea className="min-h-24 w-full border bg-card p-3 text-sm" placeholder="Tell us what you think" maxLength={1000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <input type="file" accept="image/*" className="text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(URL.createObjectURL(f)); }} />
            <Button variant="ink" type="submit" className="w-full">Submit review</Button>
          </form>
        </div>
        <div className="divide-y">
          {reviews.map((r) => (
            <article key={r.id} className="py-6 first:pt-0">
              <div className="flex items-center justify-between"><Stars rating={r.rating} /><span className="text-xs text-muted-foreground">{r.date}</span></div>
              <p className="mt-2 font-serif text-xl">{r.title}</p>
              <p className="mt-1 text-sm text-foreground/80">{r.body}</p>
              {r.photo && <img src={r.photo} alt="Review photo" loading="lazy" className="mt-3 size-24 object-cover" width={96} height={96} />}
              <p className="mt-3 flex items-center gap-2 text-xs tracking-wider uppercase">{r.name}
                {r.verified && <span className="inline-flex items-center gap-1 text-success normal-case tracking-normal"><BadgeCheck className="size-3.5" /> Verified buyer</span>}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
