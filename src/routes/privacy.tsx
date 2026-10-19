import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/privacy")({
  head: staticHead("Privacy policy", "How Snacelace collects, uses and protects your personal information."),
  component: () => (
    <>
      <PageHeader eyebrow="Legal" title="Privacy policy" />
      <Prose>
        <p className="text-sm text-muted-foreground">Last updated: [date] — placeholder content, have it reviewed by a legal professional.</p>
        <h2>Information we collect</h2><p>Name, email, shipping address and order details you provide at checkout. Payment details are handled by our payment providers and never stored on our servers.</p>
        <h2>How we use it</h2><ul><li>To fulfil and deliver your orders</li><li>To send order updates</li><li>To send marketing emails, only if you opt in</li></ul>
        <h2>Cookies</h2><p>We use essential cookies to run the store, and optional analytics cookies only with your consent.</p>
        <h2>Your rights</h2><p>You can request access to, correction of, or deletion of your data at any time by emailing hello@snacelace.com.</p>
      </Prose>
    </>
  ),
});
