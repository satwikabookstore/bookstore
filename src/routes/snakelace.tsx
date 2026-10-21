import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Minus, Plus, Play, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { useCatalog } from "@/lib/catalog";
import { useCurrency } from "@/lib/currency";
import { PLACEHOLDER_IMAGE } from "@/lib/products";
import { cn } from "@/lib/utils";
import snakelaceVideoA from "@/assets/Snakelace/gemini_generated_video_9e982815.mp4";
import snakelaceVideoB from "@/assets/Snakelace/gemini_generated_video_bd4f5728.mp4";

export const Route = createFileRoute("/snakelace")({
  head: () => ({
    meta: [
      { title: "Snakelace — Snacelace" },
      {
        name: "description",
        content:
          "Meet the Snakelace: a sculptural scale-texture omega necklace in waterproof gold. Watch it move, then buy yours.",
      },
      { property: "og:title", content: "Snakelace — Jewelry for a higher you" },
      { property: "og:description", content: "Scale by scale, made to move with you" },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SnakelaceLanding,
});

function SnakelaceLanding() {
  const { getProduct, loading } = useCatalog();
  const product = getProduct("snakelace");
  const { format } = useCurrency();
  const { add, setOpen } = useCart();
  const navigate = useNavigate();
  const [media, setMedia] = useState(0);
  const [finish, setFinish] = useState("gold");
  const [style, setStyle] = useState("Classic Scale");
  const [length, setLength] = useState('18"');
  const [qty, setQty] = useState(1);
  const buyRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!product) return;
    setFinish(String(product.finishes[0] ?? "gold"));
    setStyle(product.styles[0] ?? "Classic Scale");
    setLength(product.lengths[0] ?? '18"');
  }, [product]);

  if (loading) {
    return <div className="py-32 text-center text-muted-foreground">Loading…</div>;
  }
  if (!product) {
    return (
      <div className="py-32 text-center">
        <p className="text-muted-foreground">Snakelace is not in the catalog yet.</p>
        <Link to="/shop" className="mt-4 inline-block underline">
          Shop all
        </Link>
      </div>
    );
  }

  const videos = product.videos?.length ? product.videos : [snakelaceVideoA, snakelaceVideoB];
  const gallery = [
    ...product.images.map((src) => ({ type: "image" as const, src })),
    ...videos.map((src) => ({ type: "video" as const, src })),
  ];
  const active = gallery[media] ?? { type: "image" as const, src: PLACEHOLDER_IMAGE };

  const addToCart = () => add({ slug: product.slug, finish, style, length, qty });
  const scrollToBuy = () => buyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div>
      <section className="relative min-h-[88vh]">
        <img
          src={product.images[0]}
          alt="Snakelace worn on the collarbone"
          width={1600}
          height={1600}
          className="absolute inset-0 size-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/45 to-ink/20" />
        <div className="relative mx-auto flex min-h-[88vh] max-w-7xl flex-col justify-end px-4 pb-16 pt-28 md:px-8 md:pb-20">
          <div className="max-w-xl animate-fade-up text-ink-foreground">
            <p className="font-serif text-sm tracking-[0.35em] text-gold uppercase md:text-base">Snacelace</p>
            <h1 className="mt-4 font-serif text-5xl leading-[1.05] md:text-7xl">Snakelace</h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-foreground/85 md:text-base">
              {product.tagline}. Waterproof. Adjustable. Made to be worn every day.
            </p>
            <p className="mt-5 font-serif text-2xl text-gold">{format(product.priceUsd)}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button variant="gold" size="lg" onClick={scrollToBuy}>
                Buy the Snakelace
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-ink-foreground/40 bg-transparent text-ink-foreground hover:bg-ink-foreground/10"
              >
                <a href="#films">Watch films</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
        <div className="mb-10 max-w-2xl">
          <p className="eyebrow">Highlight piece</p>
          <h2 className="mt-3 text-4xl md:text-5xl">See every scale</h2>
          <p className="mt-4 text-muted-foreground">
            Flat lay, on-body, and length options — swipe the gallery, then play the films below.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:gap-10">
          <div>
            <div className="relative aspect-[4/5] overflow-hidden bg-muted md:aspect-square">
              {active.type === "image" ? (
                <img
                  key={active.src}
                  src={active.src}
                  alt={product.name}
                  className="size-full animate-fade-up object-cover"
                  width={1200}
                  height={1200}
                />
              ) : (
                <video
                  key={active.src}
                  src={active.src}
                  className="size-full object-cover"
                  controls
                  playsInline
                  muted
                  loop
                  autoPlay
                />
              )}
            </div>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {gallery.map((item, i) => (
                <button
                  key={`${item.type}-${item.src}`}
                  type="button"
                  onClick={() => setMedia(i)}
                  className={cn(
                    "relative size-16 shrink-0 overflow-hidden border-2 md:size-20",
                    i === media ? "border-primary" : "border-transparent",
                  )}
                  aria-label={item.type === "video" ? `Play film ${i + 1}` : `View image ${i + 1}`}
                >
                  {item.type === "image" ? (
                    <img src={item.src} alt="" className="size-full object-cover" loading="lazy" width={80} height={80} />
                  ) : (
                    <>
                      <video src={item.src} muted playsInline className="size-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-ink/35">
                        <Play className="size-4 fill-ink-foreground text-ink-foreground" />
                      </span>
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-center">
            <p className="leading-relaxed text-foreground/85">{product.description}</p>
            <ul className="mt-8 space-y-3 text-sm">
              {product.benefits.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="text-primary">✦</span>
                  {b}
                </li>
              ))}
            </ul>
            <Button variant="ink" size="lg" className="mt-10 w-full sm:w-auto" onClick={scrollToBuy}>
              Choose yours — {format(product.priceUsd)}
            </Button>
            <Link
              to="/products/$slug"
              params={{ slug: product.slug }}
              className="mt-4 text-sm text-muted-foreground underline underline-offset-4"
            >
              Open full product page
            </Link>
          </div>
        </div>
      </section>

      <section id="films" className="border-y bg-ink text-ink-foreground">
        <div className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <div className="mb-10 max-w-xl">
            <p className="text-xs tracking-[0.25em] text-gold uppercase">In motion</p>
            <h2 className="mt-3 font-serif text-4xl md:text-5xl">Two films, one piece</h2>
            <p className="mt-4 text-sm text-ink-foreground/75 md:text-base">
              Share this page on social — both clips are ready to watch here before you buy.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 md:gap-6">
            {videos.map((src, i) => (
              <FilmCard key={src} src={src} label={`Film 0${i + 1}`} />
            ))}
          </div>
        </div>
      </section>

      <section ref={buyRef} id="buy" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 md:px-8 md:py-24">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="overflow-hidden bg-muted">
            <img
              src={product.images[1] ?? product.images[0]}
              alt="Snakelace flat product shot"
              className="aspect-square w-full object-cover"
              width={1024}
              height={1024}
            />
          </div>

          <div>
            <p className="eyebrow">Ready to wear</p>
            <h2 className="mt-3 text-4xl md:text-5xl">{product.name}</h2>
            <p className="mt-4 text-2xl">{format(product.priceUsd)}</p>
            <p className="mt-2 text-xs text-success">● In stock — ships in 1–2 business days</p>

            <div className="mt-8 space-y-5">
              <Option label="Finish" values={product.finishes} value={finish} onChange={(v) => setFinish(v as typeof finish)} />
              <Option label="Style" values={product.styles} value={style} onChange={setStyle} />
              <Option label="Length" values={product.lengths} value={length} onChange={setLength} />
              <div>
                <p className="mb-2 text-xs tracking-widest uppercase">Quantity</p>
                <div className="inline-flex items-center border">
                  <button aria-label="Decrease" className="p-3" onClick={() => setQty(Math.max(1, qty - 1))}>
                    <Minus className="size-3" />
                  </button>
                  <span className="w-10 text-center">{qty}</span>
                  <button aria-label="Increase" className="p-3" onClick={() => setQty(Math.min(10, qty + 1))}>
                    <Plus className="size-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <Button
                variant="ink"
                size="lg"
                onClick={() => {
                  addToCart();
                  setOpen(true);
                }}
              >
                Add to bag
              </Button>
              <Button
                variant="gold"
                size="lg"
                onClick={() => {
                  addToCart();
                  navigate({ to: "/checkout" });
                }}
              >
                Buy now
              </Button>
            </div>

            <div className="mt-6 flex items-center gap-3 border border-primary/40 bg-accent/40 p-4">
              <ShieldCheck className="size-8 shrink-0 text-primary" strokeWidth={1.3} />
              <div>
                <p className="font-serif text-lg">30-day money-back guarantee</p>
                <p className="text-xs text-muted-foreground">Share the link. If it isn’t right, return it free of drama.</p>
              </div>
            </div>

            {product.images[2] && (
              <div className="mt-10">
                <p className="eyebrow">Fit guide</p>
                <h3 className="mt-2 font-serif text-2xl">Gold extenders included</h3>
                <img
                  src={product.images[2]}
                  alt="Available gold extender lengths"
                  className="mt-4 w-full border bg-card object-contain p-4"
                  width={1024}
                  height={700}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="sticky bottom-0 z-30 border-t bg-background/95 px-4 py-3 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div>
            <p className="font-serif text-lg">Snakelace</p>
            <p className="text-sm">{format(product.priceUsd)}</p>
          </div>
          <Button variant="gold" onClick={scrollToBuy}>
            Buy
          </Button>
        </div>
      </div>
    </div>
  );
}

function FilmCard({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
    };
  }, []);

  return (
    <figure className="group relative overflow-hidden bg-black">
      <video
        ref={ref}
        src={src}
        className="aspect-[9/16] w-full object-cover md:aspect-[3/4]"
        controls
        playsInline
        loop
        muted
        preload="metadata"
      />
      {!playing && (
        <button
          type="button"
          className="absolute inset-0 flex items-center justify-center bg-ink/20 transition-opacity group-hover:bg-ink/10"
          onClick={() => void ref.current?.play()}
          aria-label={`Play ${label}`}
        >
          <span className="flex size-14 items-center justify-center rounded-full border border-ink-foreground/50 bg-ink/50 backdrop-blur-sm">
            <Play className="size-5 fill-ink-foreground text-ink-foreground" />
          </span>
        </button>
      )}
      <figcaption className="pointer-events-none absolute bottom-4 left-4 text-xs tracking-[0.25em] text-ink-foreground/80 uppercase">
        {label}
      </figcaption>
    </figure>
  );
}

function Option({
  label,
  values,
  value,
  onChange,
}: {
  label: string;
  values: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-xs tracking-widest uppercase">
        {label}: <span className="text-muted-foreground capitalize">{value}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={cn(
              "border px-4 py-2 text-sm capitalize transition-colors",
              v === value ? "border-foreground bg-foreground text-background" : "hover:border-foreground",
            )}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}
