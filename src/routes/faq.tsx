import { createFileRoute } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageHeader } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/faq")({
  head: staticHead("FAQ", "Answers about materials, shipping, returns and caring for your Snacelace jewelry."),
  component: Faq,
});

const faqs: [string, string][] = [
  ["What are your necklaces made of?", "316L stainless steel with 18k gold PVD plating (gold finish) or a polished natural finish (silver)."],
  ["Can I shower or swim with them?", "Yes. They're waterproof and resist tarnish from water, sweat and perfume."],
  ["Are they hypoallergenic?", "Yes — nickel-free and lead-free, suitable for sensitive skin."],
  ["How long does shipping take?", "Orders ship in 1–2 business days. Delivery takes 3–7 days domestically and 7–14 days internationally."],
  ["Is shipping free?", "Free tracked shipping on orders over $75. Below that, a flat rate is shown at checkout."],
  ["What is your return policy?", "Return any unworn piece within 30 days of delivery for a full refund."],
  ["How do I track my order?", "Use the Track Order page with your order number and email, or the tracking link in your shipping email."],
  ["Which currencies do you accept?", "Prices are shown in your local currency automatically; you can switch currency in the header."],
];

function Faq() {
  return (
    <div className="mx-auto max-w-2xl px-4">
      <PageHeader eyebrow="Help" title="Frequently asked" />
      <Accordion type="single" collapsible className="border-t">
        {faqs.map(([q, a]) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger className="font-serif text-xl font-normal">{q}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
