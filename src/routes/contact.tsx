import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/site/bits";
import { business } from "@/lib/business";
import { staticHead } from "@/lib/static-head";

export const Route = createFileRoute("/contact")({
  head: staticHead("Contact", "Get help choosing a book or with an existing Satwika Book Store order."),
  component: Contact,
});

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Enter a valid email").max(255),
  message: z.string().trim().min(1, "Message is required").max(1000),
});

function Contact() {
  const [f, setF] = useState({ name: "", email: "", message: "" });
  return (
    <div className="mx-auto max-w-xl px-4">
      <PageHeader eyebrow="We are here to help" title="Contact us">Questions about a title, edition or order? We normally reply within one business day.</PageHeader>
      <address className="mb-8 space-y-3 text-sm not-italic text-muted-foreground">
        <p>
          {business.legalName}<br />
          {business.addressLines.map((line) => (
            <span key={line}>
              {line}
              <br />
            </span>
          ))}
        </p>
        <p>
          Email <a className="underline" href={`mailto:${business.email}`}>{business.email}</a>
        </p>
        <p>Phone <a className="underline" href={`tel:${business.phone.replace(/\s/g, "")}`}>{business.phone}</a></p>
      </address>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const r = schema.safeParse(f);
        if (!r.success) { toast.error(r.error.issues[0]?.message ?? "Please check the form"); return; }
        toast.success("Message sent — we'll be in touch soon.");
        setF({ name: "", email: "", message: "" });
      }}>
        <input maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Name" className="h-12 w-full rounded-xl border bg-card px-4 text-sm" />
        <input type="email" maxLength={255} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Email" className="h-12 w-full rounded-xl border bg-card px-4 text-sm" />
        <textarea maxLength={1000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="How can we help?" className="min-h-36 w-full rounded-xl border bg-card p-4 text-sm" />
        <Button variant="ink" size="lg" className="w-full" type="submit">Send message</Button>
      </form>
    </div>
  );
}
