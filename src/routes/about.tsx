import { createFileRoute } from "@tanstack/react-router";
import { BookHeart, BookOpenCheck, Truck } from "lucide-react";
import { PageHeader, Prose } from "@/components/site/bits";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/about")({
  head: staticHead("About us", "The story behind Satwika Book Store and our reader-first bookstore."),
  component: () => (
    <>
      <PageHeader eyebrow="Our story" title="Books that shape your future" />
      <div className="mx-auto mb-12 grid max-w-5xl gap-4 px-4 sm:grid-cols-3">
        <AboutCard icon={BookOpenCheck} title="Curated catalog" text="Useful editions selected for students, aspirants and lifelong readers." />
        <AboutCard icon={BookHeart} title="Honest value" text="Clear MRP, sale price and stock information on every book." />
        <AboutCard icon={Truck} title="Delivered with care" text="Secure packing, reliable shipping and order tracking across India." />
      </div>
      <Prose>
        <p>Satwika Book Store is an independent online bookstore built to make serious reading easier to discover and more affordable. We focus on current affairs, history, polity, economics, geography and competitive-exam books.</p>
        <p>Every title is presented with the practical details a reader needs: author, publisher, edition, language, pages, ISBN, availability and a transparent discount.</p>
        <h2>How we choose books</h2>
        <p>We look for clear writing, reliable publishers and editions that match the current syllabus or subject. Our catalog is organized by categories so customers can browse a specific shelf or select All to see the complete collection.</p>
        <h2>Our promise</h2>
        <ul><li>Honest pricing and visible stock.</li><li>Secure checkout and trackable orders.</li><li>Responsive help before and after your purchase.</li></ul>
      </Prose>
    </>
  ),
});

function AboutCard({ icon: Icon, title, text }: { icon: typeof BookOpenCheck; title: string; text: string }) {
  return <div className="rounded-2xl border bg-white p-5 shadow-sm"><span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span><h2 className="mt-4 text-lg font-extrabold">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p></div>;
}
