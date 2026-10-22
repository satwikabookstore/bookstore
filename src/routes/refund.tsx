import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { business, businessAddress } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/refund")({
  head: staticHead(
    "Refund & Cancellation Policy",
    "How to cancel a Snacelace jewelry order and how refunds are issued.",
  ),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Refund & Cancellation Policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 22 October 2026.</p>
        <p>
          Snacelace sells jewelry. This policy explains how you can cancel an order and when a refund is issued.
          Questions can be sent to <a href={`mailto:${business.email}`}>{business.email}</a> or {business.phoneDisplay}.
        </p>
        <h2>Cancellation</h2>
        <p>
          You can cancel an order before it ships by emailing {business.email} with your order number.
          If the order has not shipped, we cancel it and refund the full amount paid, including any prepaid shipping.
        </p>
        <p>Orders that have already been handed to the courier cannot be cancelled. They can be refused on delivery or returned under the refund rules below.</p>
        <h2>Refunds</h2>
        <p>
          Unworn jewelry in its original packaging can be returned within 30 days of delivery for a refund of the
          merchandise price to the original payment method. Tell us your order number from the Contact page and we
          will send return instructions within one business day.
        </p>
        <ul>
          <li>Items must be unworn, unaltered, and in the original packaging.</li>
          <li>Engraved or personalised pieces are final sale and cannot be refunded.</li>
          <li>Refunds are started within 5 business days of the return reaching us. Your bank may take additional days to show the credit.</li>
        </ul>
        <h2>Cash on Delivery</h2>
        <p>
          Cash on Delivery orders pay a ₹100 advance online, unless checkout shows a different advance. The courier collects the balance.
        </p>
        <ul>
          <li>If we cancel the order before it ships, the advance is refunded to the original payment method.</li>
          <li>If you refuse the parcel or it is returned to us, the advance is not refunded.</li>
          <li>Orders at or below the advance are charged in full and are not Cash on Delivery.</li>
        </ul>
        <h2>Contact</h2>
        <p>
          {businessAddress}. Email <a href={`mailto:${business.email}`}>{business.email}</a>. Phone{" "}
          <a href={`tel:${business.phoneTel}`}>{business.phoneDisplay}</a>.
        </p>
      </Prose>
    </>
  ),
});