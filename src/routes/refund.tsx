import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { business, businessAddress } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/refund")({
  head: staticHead(
    "Refund & Cancellation Policy",
    "How to cancel a Satwika Book Store order and how refunds are issued.",
  ),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Refund & Cancellation Policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 23 November 2026.</p>
        <p>
          Satwika Book Store sells printed books and study materials. This policy explains how you can cancel an order and when a refund is issued.
          Questions can be sent to <a href={`mailto:${business.email}`}>{business.email}</a>.
        </p>
        <h2>Cancellation</h2>
        <p>
          You can cancel an order before it ships by emailing {business.email} with your order number.
          If the order has not shipped, we cancel it and refund the full amount paid, including any prepaid shipping.
        </p>
        <p>Orders that have already been handed to the courier cannot be cancelled, but eligible books can be returned under the refund rules below.</p>
        <h2>Refunds</h2>
        <p>
          Unused books in original, resaleable condition can be returned within 7 days of delivery for a refund of the
          merchandise price to the original payment method. Tell us your order number from the Contact page and we
          will send return instructions within one business day.
        </p>
        <ul>
          <li>Books must be unread, unmarked, undamaged and in their original wrapping where applicable.</li>
          <li>Digital products, downloadable material and books with access codes that have been opened cannot be returned.</li>
          <li>Refunds are started within 5 business days of the return reaching us. Your bank may take additional days to show the credit.</li>
        </ul>
        <h2>Payment refunds</h2>
        <p>All orders are prepaid online. Approved cancellations and returns are refunded to the original payment method.</p>
        <h2>Contact</h2>
        <p>
          {businessAddress}. Email <a href={`mailto:${business.email}`}>{business.email}</a>.
        </p>
      </Prose>
    </>
  ),
});
