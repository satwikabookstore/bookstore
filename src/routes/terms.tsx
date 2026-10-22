import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/terms")({
  head: staticHead("Terms of service", "The terms that apply when you shop with Snacelace."),
  component: () => (
    <>
      <PageHeader eyebrow="Legal" title="Terms of service" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: [date] — placeholder content, have it reviewed by a legal professional.</p>
        <h2>Orders</h2><p>By placing an order you confirm the information provided is accurate. We reserve the right to cancel orders in cases of suspected fraud or pricing errors.</p>
        <h2>Pricing</h2><p>Prices are set in USD and shown in your local currency for convenience using current exchange rates. Your card issuer may apply its own rate.</p>
        <h2>Warranty</h2><p>Every piece is covered against manufacturing defects for 12 months from delivery.</p>
        <h2>Contact</h2><p>Snacelace Jewelry Ltd., No. 814, 16th Main Rd, Near MICO Layout, Lakshmi Layout, 2nd Stage, BTM Layout, near police station, Bengaluru, Karnataka 560076. Use the Contact page on this site.</p>
      </Prose>
    </>
  ),
});
