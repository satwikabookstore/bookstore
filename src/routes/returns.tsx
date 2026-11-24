import { Link, createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/returns")({
  head: staticHead("Returns & refunds", "How to return an unused or incorrect book to Satwika Book Store."),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Returns & refunds" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 23 November 2026. See also the <Link to="/refund" className="underline">Refund & Cancellation Policy</Link>.</p>
        <h2>7-day return window</h2><p>Eligible books can be returned within 7 days of delivery for a refund to the original payment method.</p>
        <h2>Conditions</h2><ul><li>Books must be unread, unmarked and in resaleable condition.</li><li>Opened access codes, digital products and downloadable material are final sale.</li><li>Report damaged or incorrect books promptly and include photos of the parcel and item.</li></ul>
        <h2>How to return</h2><p>Send a message on the Contact page with your order number. We'll send return instructions within one business day.</p>
        <h2>Refund timing</h2><p>Refunds are issued within 5 business days of receiving your return. Your bank may take a few more days to process it.</p>
        <h2>Online-payment refunds</h2>
        <p>All approved refunds are returned to the original online payment method.</p>
      </Prose>
    </>
  ),
});
