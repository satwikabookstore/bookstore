import { createFileRoute } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageHeader } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/faq")({
  head: staticHead("FAQ", "Answers about books, editions, payments, shipping and returns."),
  component: Faq,
});

const faqs: [string, string][] = [
  ["How do I browse by category?", "Choose All to see the complete catalog or select any category chip to show only the books on that shelf."],
  ["How do I know which edition I am buying?", "The edition, publisher, language, pages and ISBN are listed on each book page. Contact us before ordering if you need help comparing editions."],
  ["Are the books new?", "Unless a product page clearly says otherwise, books are new copies sourced for retail sale."],
  ["How long does shipping take?", "Orders are normally processed in 1–2 business days. The estimated delivery time for your PIN code is shown during checkout."],
  ["Is shipping free?", "Delivery is free when the cart reaches the threshold shown on the storefront. Otherwise, the available courier charge is shown before payment."],
  ["Which payment methods do you accept?", "All orders are prepaid securely through Razorpay using UPI, cards or net banking."],
  ["What is your return policy?", "Unused books in original, resaleable condition can be returned according to our returns policy. Damaged or incorrect books should be reported as soon as possible."],
  ["How do I track my order?", "Use the Track Order page with your order number and phone, or open the tracking link shared after dispatch."],
];

function Faq() {
  return (
    <div className="mx-auto max-w-2xl px-4">
      <PageHeader eyebrow="Help" title="Frequently asked" />
      <Accordion type="single" collapsible className="border-t">
        {faqs.map(([q, a]) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger className="text-base font-bold">{q}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
