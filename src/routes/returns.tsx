import { Link, createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/returns")({
  head: staticHead("Returns & refunds", "Our 30-day money-back guarantee and how to return a Snacelace piece."),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Returns & refunds" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 22 October 2026. See also the <Link to="/refund" className="underline">Refund & Cancellation Policy</Link>.</p>
        <h2>30-day money-back guarantee</h2><p>If you're not completely happy, return your item within 30 days of delivery for a full refund to your original payment method.</p>
        <h2>Conditions</h2><ul><li>Items must be unworn and in original packaging.</li><li>Engraved or personalised items are final sale.</li></ul>
        <h2>How to return</h2><p>Send a message on the Contact page with your order number. We'll send return instructions within one business day.</p>
        <h2>Refund timing</h2><p>Refunds are issued within 5 business days of receiving your return. Your bank may take a few more days to process it.</p>
        <h2>Cash on Delivery advance</h2>
        <p>Cash on Delivery orders pay a small advance online (₹100 unless a different amount is shown at checkout). That advance is adjusted against the order: the delivery person collects only the balance.</p>
        <ul>
          <li>If we cancel the order before it ships, the advance is refunded to the original payment method.</li>
          <li>If you refuse the parcel or it returns to us (RTO), the advance is not refunded, unless the checkout checkbox said otherwise.</li>
          <li>Orders at or below the advance amount are charged in full and are not Cash on Delivery.</li>
        </ul>
      </Prose>
    </>
  ),
});
