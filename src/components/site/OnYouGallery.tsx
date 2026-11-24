import { Link } from "@tanstack/react-router";
import { BadgeCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Stars } from "@/components/site/bits";
import { fetchPublicReviews, loadPublicReviews } from "@/lib/public-catalog";

export type CustomerReview = {
  id: string;
  customer_name: string;
  city: string;
  rating: number;
  body: string;
  image_url: string;
  product_id?: string | null;
  product_slug?: string | null;
  product_name?: string | null;
  source: string;
  verified: boolean;
  review_date: string;
};

function formatDate(d: string) {
  try {
    return new Date(d).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return d;
  }
}

export function OnYouGallery() {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [average, setAverage] = useState(0);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<CustomerReview | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        let data;
        let source = "API";
        try {
          data = await fetchPublicReviews();
        } catch {
          data = await loadPublicReviews();
          source = "Supabase";
        }
        if (!alive) return;
        console.info(`Reviews source: ${source}`);
        setReviews(data.reviews || []);
        setAverage(data.average || 0);
        setCount(data.count || 0);
      } catch {
        if (!alive) return;
        setReviews([]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading || count === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 py-20 md:px-8">
      <div className="mb-8 text-center">
        <p className="eyebrow">#ReadersOfSatwika</p>
        <h2 className="mt-3 text-4xl md:text-5xl">On you</h2>
        <p className="mt-3 text-sm text-muted-foreground">Worn and loved by our customers</p>
        <div className="mt-5 flex items-center justify-center gap-2 text-sm">
          <Stars rating={average} />
          <span className="font-medium">{average.toFixed(1)}</span>
          <span className="text-muted-foreground">· {count} reviews</span>
        </div>
      </div>

      <div className="columns-2 gap-3 md:columns-3 md:gap-4">
        {reviews.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setActive(r)}
            className="mb-3 w-full break-inside-avoid overflow-hidden border bg-card text-left transition-shadow hover:shadow-md md:mb-4"
          >
            <img
              src={r.image_url}
              alt={`${r.customer_name} reading a Satwika Book Store title${r.city ? ` in ${r.city}` : ""}`}
              loading="lazy"
              width={600}
              height={800}
              className="w-full object-cover"
            />
            <div className="space-y-2 p-3 md:p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Stars rating={r.rating} />
                {r.verified && (
                  <span className="inline-flex items-center gap-1 text-[0.65rem] tracking-wider uppercase">
                    <BadgeCheck className="size-3.5 text-foreground" /> Verified buyer
                  </span>
                )}
              </div>
              <p className="text-sm leading-relaxed text-foreground/90">“{r.body}”</p>
              <p className="text-xs tracking-wider text-muted-foreground uppercase">
                {r.customer_name}
                {r.city ? ` · ${r.city}` : ""} · {formatDate(r.review_date)}
              </p>
            </div>
          </button>
        ))}
      </div>

      {active && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActive(null)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close"
              className="absolute right-3 top-3 z-10 rounded-full bg-background/90 p-2"
              onClick={() => setActive(null)}
            >
              <X className="size-4" />
            </button>
            <img
              src={active.image_url}
              alt={`${active.customer_name} reading a Satwika Book Store title`}
              className="max-h-[55vh] w-full object-contain bg-secondary"
            />
            <div className="space-y-3 p-5 md:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Stars rating={active.rating} />
                {active.verified && (
                  <span className="inline-flex items-center gap-1 text-xs tracking-wider uppercase">
                    <BadgeCheck className="size-3.5" /> Verified buyer
                  </span>
                )}
              </div>
              <p className="font-serif text-xl leading-relaxed">“{active.body}”</p>
              <p className="text-sm text-muted-foreground">
                {active.customer_name}
                {active.city ? ` · ${active.city}` : ""} · {formatDate(active.review_date)}
                {active.source !== "website" ? ` · via ${active.source}` : ""}
              </p>
              {active.product_slug && (
                <Button asChild variant="ink" size="lg" className="mt-2">
                  <Link to="/products/$slug" params={{ slug: active.product_slug }}>
                    Shop this necklace{active.product_name ? ` · ${active.product_name}` : ""}
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
