import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/returns")({
  head: staticHead("Returns & refunds", "Our 30-day money-back guarantee and how to return a Snacelace piece."),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Returns & refunds" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: [date] — placeholder content, please review.</p>
        <h2>30-day money-back guarantee</h2><p>If you're not completely happy, return your item within 30 days of delivery for a full refund to your original payment method.</p>
        <h2>Conditions</h2><ul><li>Items must be unworn and in original packaging.</li><li>Engraved or personalised items are final sale.</li></ul>
        <h2>How to return</h2><p>Email hello@snacelace.com with your order number. We'll send return instructions within one business day.</p>
        <h2>Refund timing</h2><p>Refunds are issued within 5 business days of receiving your return. Your bank may take a few more days to process it.</p>
      </Prose>
    </>
  ),
});
