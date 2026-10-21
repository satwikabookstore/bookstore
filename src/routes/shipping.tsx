import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/shipping")({
  head: staticHead("Shipping policy", "Processing times, delivery estimates and shipping rates for Snacelace orders."),
  component: () => (
    <>
      <PageHeader eyebrow="Policies" title="Shipping policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: [date] — placeholder content, please review.</p>
        <h2>Processing</h2><p>Orders are processed within 1–2 business days. You'll receive an email with tracking once your order ships.</p>
        <h2>Delivery times</h2><ul><li>Domestic: 3–7 business days</li><li>International: 7–14 business days</li></ul>
        <h2>Rates</h2><p>Free tracked shipping on orders over $75 (or the India threshold shown at checkout). Orders below this ship for the Delhivery charge shown at checkout.</p>
        <h2>Cash on Delivery</h2>
        <p>Where Delhivery offers COD for your PIN, you can pay a ₹100 advance now and the rest in cash to the delivery person. The advance is part of the order total, not an extra fee. The amount due on delivery is shown before you pay. COD is hidden when the PIN does not support it.</p>
        <h2>Customs & duties</h2><p>International orders may be subject to import duties, which are the responsibility of the recipient.</p>
        <h2>Lost or damaged parcels</h2><p>Contact us via the Contact page within 14 days and we'll make it right.</p>
      </Prose>
    </>
  ),
});
