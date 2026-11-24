import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/shipping")({
  head: staticHead("Shipping policy", "Processing times, delivery estimates and shipping rates for book orders."),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Shipping policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 23 November 2026.</p>
        <h2>Processing</h2><p>Orders are processed within 1–2 business days. You'll receive an email with tracking once your order ships.</p>
        <h2>Delivery times</h2><ul><li>Metro cities: typically 3–5 business days</li><li>Other serviceable locations: typically 5–9 business days</li></ul>
        <h2>Rates</h2><p>Free tracked delivery applies above the cart threshold shown on the storefront. For smaller orders, the available courier charge is shown at checkout.</p>
        <h2>Online payment</h2><p>All orders must be paid in full at checkout through Razorpay using UPI, cards or net banking.</p>
        <h2>Manual fulfilment</h2><p>Our team selects and books the courier manually after payment. When the parcel is dispatched, the courier name and tracking link are added to your order.</p>
        <h2>Lost or damaged parcels</h2><p>Contact us via the Contact page within 14 days and we'll make it right.</p>
      </Prose>
    </>
  ),
});
