import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, RotateCcw, Truck, PackageCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/site/bits";
import { OnYouGallery } from "@/components/site/OnYouGallery";
import { useCatalog } from "@/lib/catalog";
import { heroImage } from "@/lib/products";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Snacelace — Serpent necklaces in gold & silver" },
      {
        name: "description",
        content: "Waterproof, hypoallergenic serpent necklaces. Free tracked shipping and 30-day returns.",
      },
      { property: "og:title", content: "Snacelace — Jewelry for a higher you" },
      {
        property: "og:description",
        content: "Waterproof, hypoallergenic serpent necklaces in 18k gold and silver.",
      },
    ],
  }),
  component: Home,
});

const trust = [
  { icon: Truck, title: "Free shipping", text: "On orders over $75, worldwide" },
  { icon: RotateCcw, title: "30-day returns", text: "Money back, no questions asked" },
  { icon: Lock, title: "Secure payment", text: "Encrypted, trusted checkout" },
  { icon: PackageCheck, title: "Tracked delivery", text: "Follow your order every step" },
];

function Home() {
  const { products, loading, error, refresh } = useCatalog();
  return (
    <>
      <section className="relative">
        <img
          src={heroImage}
          alt="Gold serpent necklace worn on collarbone"
          width={1600}
          height={1008}
          className="h-[78vh] min-h-[520px] w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-ink/30 to-transparent" />
        <div className="absolute inset-0 mx-auto flex max-w-7xl items-center px-4 md:px-8">
          <div className="max-w-lg animate-fade-up text-ink-foreground">
            <p className="eyebrow">New · The Serpent Collection</p>
            <h1 className="mt-4 text-5xl leading-[1.05] md:text-7xl">
              Jewelry for a <em className="text-gradient-gold">higher</em> you
            </h1>
            <p className="mt-5 max-w-md text-sm leading-relaxed opacity-85 md:text-base">
              Sculpted serpent necklaces in waterproof 18k gold and sterling-tone silver. Made to be
              worn every day.
            </p>
            <Button asChild variant="gold" size="lg" className="mt-8">
              <Link to="/shop">Shop the collection</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-10 md:grid-cols-4 md:px-8">
          {trust.map((t) => (
            <div key={t.title} className="flex flex-col items-center gap-2 text-center">
              <t.icon className="size-6 text-primary" strokeWidth={1.3} />
              <p className="font-serif text-lg">{t.title}</p>
              <p className="text-xs text-muted-foreground">{t.text}</p>
            </div>
          ))}
        </div>
      </section>

      {(() => {
        const highlight = products.find((p) => p.highlight);
        if (!highlight) return null;
        return (
          <section className="relative overflow-hidden bg-ink text-ink-foreground">
            <div className="mx-auto grid max-w-7xl lg:grid-cols-2">
              <Link to="/snakelace" className="relative block min-h-[420px] lg:min-h-[560px]">
                <img
                  src={highlight.images[0]}
                  alt={highlight.name}
                  className="absolute inset-0 size-full object-cover transition-transform duration-700 hover:scale-105"
                  width={1200}
                  height={1200}
                />
              </Link>
              <div className="flex flex-col justify-center px-4 py-16 md:px-12 md:py-20">
                <p className="text-xs tracking-[0.3em] text-gold uppercase">Highlight drop</p>
                <h2 className="mt-4 font-serif text-4xl md:text-6xl">{highlight.name}</h2>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-foreground/80 md:text-base">
                  {highlight.tagline}. Images, two films, and a direct buy link for social.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button asChild variant="gold" size="lg">
                    <Link to="/snakelace">Explore Snakelace</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="border-ink-foreground/35 bg-transparent text-ink-foreground hover:bg-ink-foreground/10"
                  >
                    <Link to="/products/$slug" params={{ slug: highlight.slug }}>
                      Shop now
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      <section className="mx-auto max-w-7xl px-4 py-20 md:px-8">
        <div className="mb-12 text-center">
          <p className="eyebrow">Bestsellers</p>
          <h2 className="mt-3 text-4xl md:text-5xl">Featured pieces</h2>
        </div>
        {loading ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3" aria-busy="true" aria-label="Loading featured pieces">
            {[0, 1, 2].map((item) => (
              <div key={item} className="animate-pulse">
                <div className="aspect-square bg-muted" />
                <div className="mx-auto mt-4 h-4 w-2/3 bg-muted" />
                <div className="mx-auto mt-2 h-3 w-1/3 bg-muted" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center" role="alert">
            <p className="text-sm text-destructive">{error}</p>
            <Button className="mt-4" variant="ink" type="button" onClick={() => void refresh()}>
              Try again
            </Button>
          </div>
        ) : products.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">No pieces are available right now.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3">
            {products.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        )}
        <div className="mt-12 text-center">
          <Button asChild variant="ink" size="lg">
            <Link to="/shop">View all</Link>
          </Button>
        </div>
      </section>

      <OnYouGallery />

      <Newsletter />
    </>
  );
}

const emailSchema = z.string().trim().email().max(255);

function Newsletter() {
  const [email, setEmail] = useState("");
  return (
    <section className="mx-auto max-w-2xl px-4 text-center">
      <p className="eyebrow">The inner circle</p>
      <h2 className="mt-3 text-4xl">Early access & quiet drops</h2>
      <p className="mt-3 text-sm text-muted-foreground">
        One thoughtful email a month. No spam, unsubscribe anytime.
      </p>
      <form
        className="mt-6 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!emailSchema.safeParse(email).success) {
            toast.error("Please enter a valid email");
            return;
          }
          toast.success("You're on the list");
          setEmail("");
        }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          className="h-12 flex-1 border bg-card px-4 text-sm"
          maxLength={255}
        />
        <Button variant="ink" size="lg" type="submit">
          Subscribe
        </Button>
      </form>
    </section>
  );
}
