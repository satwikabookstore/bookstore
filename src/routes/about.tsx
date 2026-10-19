import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { heroImage } from "@/lib/products";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/about")({
  head: staticHead("About us", "The story behind Snacelace and our serpent jewelry."),
  component: () => (
    <>
      <PageHeader eyebrow="Our story" title="Jewelry for a higher you" />
      <img src={heroImage} alt="" loading="lazy" width={1600} height={1008} className="mx-auto mb-12 aspect-[16/7] w-full max-w-6xl object-cover px-4" />
      <Prose>
        <p>Snacelace began with a single idea: the serpent, one of humanity's oldest symbols, stands for renewal, protection and transformation. We wanted to make pieces that carry that meaning — and that you can wear every single day.</p>
        <h2>How we make it</h2>
        <p>Every necklace is crafted from 316L surgical stainless steel and finished with thick 18k gold PVD plating. The result is waterproof, tarnish-resistant and hypoallergenic jewelry that holds up to real life.</p>
        <h2>Our promise</h2>
        <ul><li>Honest pricing — no inflated "was" prices.</li><li>Real reviews from real customers.</li><li>30-day returns, no questions asked.</li></ul>
        <p className="text-sm text-muted-foreground">[Placeholder — replace with your own brand story.]</p>
      </Prose>
    </>
  ),
});
