import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { business, businessAddress } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/terms")({
  head: staticHead("Terms of service", "The terms that apply when you shop with Snacelace."),
  component: () => (
    <>
      <PageHeader eyebrow="Legal" title="Terms of service" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 22 October 2026.</p>
        <h2>What we sell</h2><p>Snacelace sells jewelry, including serpent necklaces. By placing an order you confirm the information you provide is accurate.</p>
        <h2>Orders</h2><p>We may cancel an order in cases of suspected fraud, a pricing error, or if the piece is no longer available. If we cancel, any amount already paid is refunded.</p>
        <h2>Pricing</h2><p>Prices can be displayed in the currency you select. Orders paid in India are charged in Indian rupees through Razorpay. Your card issuer may apply its own conversion rate when you pay in another currency.</p>
        <h2>Warranty</h2><p>Every piece is covered against manufacturing defects for 12 months from delivery.</p>
        <h2>Contact</h2><p>{businessAddress}. Email <a href={`mailto:${business.email}`}>{business.email}</a>. Phone <a href={`tel:${business.phoneTel}`}>{business.phoneDisplay}</a>.</p>
      </Prose>
    </>
  ),
});
