import { Link, type LinkProps } from "@tanstack/react-router";
import { BookOpenCheck, LockKeyhole, Mail, MapPin, Phone, Truck } from "lucide-react";
import { business } from "@/lib/business";
import { PaymentIcons } from "./PaymentIcons";

export function Footer() {
  return (
    <footer className="mt-20 bg-[#2b1207] text-white">
      <div className="border-b border-white/10">
        <div className="mx-auto grid max-w-7xl gap-5 px-4 py-8 sm:grid-cols-3 lg:px-8">
          <TrustItem icon={Truck} title="Pan-India delivery" text="Reliable delivery with tracking" />
          <TrustItem icon={LockKeyhole} title="Secure online payments" text="UPI, cards and net banking" />
          <TrustItem icon={BookOpenCheck} title="Books you can trust" text="Quality editions, carefully packed" />
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-2 lg:grid-cols-5 lg:px-8">
        <div className="lg:col-span-2">
          <Link to="/" className="inline-flex rounded-2xl bg-white px-4 py-3" aria-label="Satwika Book Store home">
            <img src="/satwika-wordmark.svg" alt="Satwika Book Store" className="h-16 w-auto" />
          </Link>
          <p className="mt-5 max-w-md text-sm leading-6 text-white/65">
            Exam-ready reference books, current affairs and thoughtful reads at honest prices, delivered across India.
          </p>
          <address className="mt-6 space-y-3 text-sm not-italic text-white/75">
            <p className="flex items-start gap-3"><MapPin className="mt-0.5 size-4 shrink-0 text-amber-300" /> {business.addressLines.join(", ")}</p>
            <p><a href={`tel:${business.phone.replace(/\s/g, "")}`} className="flex items-center gap-3 hover:text-white"><Phone className="size-4 text-amber-300" /> {business.phone}</a></p>
            <p><a href={`mailto:${business.email}`} className="flex items-center gap-3 hover:text-white"><Mail className="size-4 text-amber-300" /> {business.email}</a></p>
          </address>
        </div>

        <FooterCol title="Shop" links={[["/shop", "All books"], ["/cart", "Your cart"], ["/track", "Track order"]]} />
        <FooterCol title="Customer care" links={[["/contact", "Contact us"], ["/faq", "Frequently asked"], ["/shipping", "Shipping policy"], ["/returns", "Returns & refunds"]]} />
        <FooterCol title="Information" links={[["/about", "About us"], ["/terms", "Terms of service"], ["/privacy", "Privacy policy"], ["/refund", "Cancellation policy"]]} />
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 sm:flex-row lg:px-8">
          <p className="text-xs text-white/50">© {new Date().getFullYear()} Satwika Book Store. All rights reserved.</p>
          <PaymentIcons />
          <p className="flex items-center gap-2 text-xs text-white/55"><LockKeyhole className="size-3.5" /> Encrypted checkout</p>
        </div>
      </div>
    </footer>
  );
}

function TrustItem({ icon: Icon, title, text }: { icon: typeof Truck; title: string; text: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-amber-300"><Icon className="size-5" /></span>
      <span><strong className="block text-sm">{title}</strong><span className="text-xs text-white/55">{text}</span></span>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [NonNullable<LinkProps["to"]>, string][] }) {
  return (
    <div>
      <p className="text-sm font-extrabold text-white">{title}</p>
      <ul className="mt-5 space-y-3 text-sm text-white/65">
        {links.map(([to, label]) => (
          <li key={to}><Link to={to} className="transition hover:text-white">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
