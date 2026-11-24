import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BookCatalog } from "@/components/site/BookCatalog";

const shopSearch = z.object({
  category: z.string().optional(),
  q: z.string().optional(),
  sort: z.enum(["featured", "low", "high", "rating", "title"]).optional(),
});

export const Route = createFileRoute("/shop")({
  validateSearch: shopSearch,
  head: () => ({
    meta: [
      { title: "Shop books — Satwika Book Store" },
      { name: "description", content: "Browse books by category, author, title, publisher or ISBN." },
      { property: "og:title", content: "Shop books — Satwika Book Store" },
      { property: "og:description", content: "Current affairs, history, polity and competitive-exam books delivered across India." },
    ],
  }),
  component: Shop,
});

function Shop() {
  const search = Route.useSearch();
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
      <div className="mb-10 rounded-3xl bg-[#2b1207] px-6 py-10 text-white md:px-10">
        <p className="text-sm font-bold text-amber-300">Satwika Book Store catalog</p>
        <h1 className="mt-2 text-4xl font-black md:text-5xl">Find your next book</h1>
        <p className="mt-3 max-w-2xl text-white/65">Choose a category or search by title, author, publisher and ISBN. Select “All” anytime to return to the complete catalog.</p>
      </div>
      <BookCatalog initialCategory={search.category} initialQuery={search.q} initialSort={search.sort} syncUrl heading="All books" />
    </div>
  );
}
