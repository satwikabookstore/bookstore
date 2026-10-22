import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { business, businessAddress } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/privacy")({
  head: staticHead("Privacy policy", "How Snacelace collects, uses and protects your personal information."),
  component: () => (
    <>
      <PageHeader eyebrow="Legal" title="Privacy policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: 22 October 2026.</p>
        <h2>Information we collect</h2><p>Name, email, phone, shipping address, and order details you provide at checkout. Card, UPI, and netbanking details are handled by Razorpay and are not stored on our servers.</p>
        <h2>How we use it</h2><ul><li>To fulfil and deliver your orders</li><li>To send order updates</li><li>To send marketing emails, only if you opt in</li></ul>
        <h2>Cookies</h2><p>We use essential cookies to run the store, and optional analytics cookies only with your consent.</p>
        <h2>Your rights</h2><p>You can request access to, correction of, or deletion of your data by emailing {business.email}.</p>
        <h2>Contact</h2><p>{businessAddress}. Email <a href={`mailto:${business.email}`}>{business.email}</a>. Phone <a href={`tel:${business.phoneTel}`}>{business.phoneDisplay}</a>.</p>
      </Prose>
    </>
  ),
});
