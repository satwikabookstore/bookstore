import { Link, type LinkProps } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { business } from "@/lib/business";
import { PaymentIcons } from "./PaymentIcons";

export function Footer() {
  return (
    <footer className="mt-24 bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-4 md:px-8">
        <div>
          <p className="font-serif text-2xl tracking-[0.25em]">SNACELACE</p>
          <p className="mt-1 eyebrow">Jewelry for a higher you</p>
          <address className="mt-6 space-y-2 text-sm not-italic opacity-80">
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
              <a href={`mailto:${business.email}`} className="underline">{business.email}</a>
              <br />
              <a href={`tel:${business.phoneTel}`} className="underline">{business.phoneDisplay}</a>
            </p>
          </address>
        </div>
        <FooterCol title="Shop" links={[["/shop", "All necklaces"], ["/track", "Track order"], ["/cart", "Cart"]]} />
        <FooterCol title="Help" links={[["/faq", "FAQ"], ["/about", "About us"]]} />
        <FooterCol
          title="Legal"
          links={[
            ["/contact", "Contact Us"],
            ["/terms", "Terms of Service"],
            ["/privacy", "Privacy Policy"],
            ["/refund", "Refund & Cancellation Policy"],
            ["/shipping", "Shipping Policy"],
          ]}
        />
      </div>
      <div className="border-t border-ink-foreground/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 md:flex-row md:px-8">
          <p className="flex items-center gap-2 text-xs opacity-70"><Lock className="size-3" /> Secure, encrypted checkout</p>
          <PaymentIcons />
          <p className="text-xs opacity-50">© {new Date().getFullYear()} Snacelace</p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [NonNullable<LinkProps["to"]>, string][] }) {
  return (
    <div>
      <p className="eyebrow">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map(([to, label]) => (
          <li key={to}><Link to={to} className="opacity-75 hover:opacity-100">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
