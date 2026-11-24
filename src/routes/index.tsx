import { createFileRoute, Link } from "@tanstack/react-router";
import { BookHeart, BookOpen, Search, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { z } from "zod";
import { BookCatalog } from "@/components/site/BookCatalog";
import { useCatalog } from "@/lib/catalog";
import { makeBookCover } from "@/lib/products";

const homeSearch = z.object({
  category: z.string().optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/")({
  validateSearch: homeSearch,
  head: () => ({
    meta: [
      { title: "Satwika Book Store — Books for every reader" },
      {
        name: "description",
        content: "Shop current affairs, history, polity, geography and competitive-exam books with secure payments and delivery across India.",
      },
      { property: "og:title", content: "Satwika Book Store — Books for every reader" },
      { property: "og:description", content: "Discover trusted books at honest prices, delivered across India." },
    ],
  }),
  component: Home,
});

function Home() {
  const search = Route.useSearch();
  const { products, categories } = useCatalog();
  const heroBooks = [...products]
    .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)))
    .slice(0, 3);
  const heroCovers = heroBooks.length
    ? heroBooks.map((book) => ({ image: book.images[0], name: book.name }))
    : [
        { image: makeBookCover("Current Affairs 2027", "Editorial Board", "current-affairs"), name: "Current Affairs 2027" },
        { image: makeBookCover("Indian Polity", "Study Circle", "polity"), name: "Indian Polity" },
        { image: makeBookCover("Modern India", "A. Deshmukh", "history"), name: "Modern India" },
      ];

  return (
    <>
      <section className="relative overflow-hidden bg-[#2b1207] text-white">
        <div className="absolute -right-32 -top-32 size-[34rem] rounded-full bg-amber-500/15 blur-3xl" />
        <div className="absolute -bottom-48 left-1/4 size-[32rem] rounded-full bg-orange-400/15 blur-3xl" />
        <div className="relative mx-auto grid min-h-[610px] max-w-7xl items-center gap-12 px-4 py-16 lg:grid-cols-[1.05fr_.95fr] lg:px-8 lg:py-20">
          <div className="max-w-2xl animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-amber-300">
              <Sparkles className="size-4" /> New editions added every week
            </p>
            <h1 className="mt-6 font-sans text-4xl font-black leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">
              The right book can change your <span className="text-amber-300">future.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/72 md:text-lg">
              Current affairs, reference books and competitive-exam essentials—carefully selected, fairly priced and delivered to your door.
            </p>
            <form action="/shop" method="get" className="relative mt-8 max-w-xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                name="q"
                placeholder="What do you want to learn today?"
                className="h-14 w-full rounded-2xl bg-white pl-12 pr-32 text-sm text-slate-950 shadow-2xl outline-none ring-4 ring-white/5 placeholder:text-slate-500 focus:ring-amber-300/30"
              />
              <button type="submit" className="absolute right-1.5 top-1.5 h-11 rounded-xl bg-primary px-5 text-sm font-extrabold text-white transition hover:bg-[#572b0d]">
                Search
              </button>
            </form>
            <div className="mt-8 flex flex-wrap gap-x-8 gap-y-4 text-sm text-white/65">
              <span><strong className="block text-xl font-black text-white">500+</strong> curated titles</span>
              <span><strong className="block text-xl font-black text-white">30+</strong> trusted publishers</span>
              <span><strong className="block text-xl font-black text-white">4.8/5</strong> reader rating</span>
            </div>
          </div>

          <div className="relative hidden h-[475px] lg:block" aria-label="Featured book covers">
            <div className="absolute inset-12 rounded-[2.5rem] border border-amber-300/15 bg-gradient-to-br from-amber-200/10 via-white/5 to-orange-950/10 shadow-2xl backdrop-blur" />
            {heroCovers.map((book, index) => (
              <img
                key={book.name}
                src={book.image}
                alt={`${book.name} cover`}
                className={`absolute top-1/2 aspect-[3/4] w-[235px] -translate-y-1/2 rounded-lg object-cover shadow-2xl shadow-black/40 ring-1 ring-amber-100/25 ${
                  index === 0 ? "left-1/2 z-20 -translate-x-1/2 -rotate-2" : index === 1 ? "left-7 z-10 -rotate-12 scale-90" : "right-7 z-10 rotate-12 scale-90"
                }`}
                width={720}
                height={960}
              />
            ))}
            <div className="absolute bottom-3 right-2 z-30 rounded-2xl border border-amber-200/50 bg-[#f1cf7a] px-5 py-3 text-center text-[#2b1207] shadow-xl shadow-black/25">
              <strong className="block text-2xl font-black">Up to 40%</strong><span className="text-xs font-bold">off selected books</span>
            </div>
          </div>
        </div>
        <a href="#shop" className="absolute bottom-5 left-1/2 hidden -translate-x-1/2 text-xs font-bold text-white/55 hover:text-white md:block">
          Explore books
        </a>
      </section>

      <section className="border-b bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-y-6 px-4 py-7 sm:grid-cols-4 lg:px-8">
          <Benefit icon={Truck} title="Fast delivery" text="Track every order" />
          <Benefit icon={ShieldCheck} title="Secure checkout" text="UPI, cards & net banking" />
          <Benefit icon={BookHeart} title="Quality editions" text="Curated by readers" />
          <Benefit icon={BookOpen} title="Easy discovery" text="Browse every category" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div><p className="eyebrow">Find your shelf</p><h2 className="mt-2 text-3xl font-bold text-slate-950">Shop by category</h2></div>
          <Link to="/shop" className="hidden text-sm font-extrabold text-primary underline-offset-4 hover:underline sm:block">View all books</Link>
        </div>
        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.filter((item) => item.active !== false).slice(0, 6).map((category, index) => (
            <a
              key={category.id}
              href={`/?category=${encodeURIComponent(category.slug)}#shop`}
              className="group rounded-2xl border bg-white p-4 transition hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg"
            >
              <span className={`flex size-11 items-center justify-center rounded-xl text-lg font-black ${categoryColors[index % categoryColors.length]}`}>
                {category.name.slice(0, 1).toUpperCase()}
              </span>
              <strong className="mt-4 block text-sm text-slate-900 group-hover:text-primary">{category.name}</strong>
              <span className="mt-1 block text-xs text-muted-foreground">{products.filter((product) => product.category === category.slug).length} books</span>
            </a>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-12 lg:px-8">
        <BookCatalog initialCategory={search.category} initialQuery={search.q} syncUrl heading="Books readers love" />
      </div>

      <section className="mx-auto max-w-7xl px-4 pb-4 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-r from-primary to-[#7a4217] px-6 py-10 text-white md:px-12 md:py-12">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div><p className="text-sm font-bold text-amber-300">Need help finding a book?</p><h2 className="mt-2 text-3xl font-black">Tell us your exam or subject.</h2><p className="mt-2 text-white/70">Our team will help you choose the right edition.</p></div>
            <Link to="/contact" className="rounded-xl bg-white px-6 py-3 text-sm font-extrabold text-primary shadow-xl transition hover:-translate-y-0.5">Talk to our book team</Link>
          </div>
        </div>
      </section>
    </>
  );
}

const categoryColors = [
  "bg-indigo-100 text-indigo-700",
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-700",
  "bg-rose-100 text-rose-700",
  "bg-sky-100 text-sky-700",
  "bg-violet-100 text-violet-700",
];

function Benefit({ icon: Icon, title, text }: { icon: typeof Truck; title: string; text: string }) {
  return (
    <div className="flex items-center gap-3 border-r px-2 last:border-0 sm:justify-center">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="size-5" /></span>
      <span><strong className="block text-sm text-slate-900">{title}</strong><span className="text-xs text-muted-foreground">{text}</span></span>
    </div>
  );
}
