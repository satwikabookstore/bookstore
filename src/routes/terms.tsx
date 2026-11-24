import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { business, businessAddress } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/terms")({
  head: staticHead("Terms of service", "The terms that apply when you shop with Satwika Book Store."),
  component: () => (
    <>
      <PageHeader eyebrow="Legal" title="Terms of service" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 23 November 2026.</p>
        <h2>What we sell</h2><p>Satwika Book Store sells printed books and study materials. By placing an order you confirm that the contact and delivery information you provide is accurate.</p>
        <h2>Orders</h2><p>We may cancel an order in cases of suspected fraud, a pricing error, or if a book is no longer available. If we cancel, any amount already paid is refunded.</p>
        <h2>Pricing</h2><p>Prices are shown in Indian rupees and include applicable taxes unless stated otherwise. Delivery charges, if any, are shown before payment.</p>
        <h2>Product information</h2><p>Cover design, printing and minor specifications can change between print runs. We identify the edition and ISBN where supplied by the publisher.</p>
        <h2>Contact</h2><p>{businessAddress}. Email <a href={`mailto:${business.email}`}>{business.email}</a>.</p>
      </Prose>
    </>
  ),
});
