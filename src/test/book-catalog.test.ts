import { describe, expect, it } from "vitest";
import { bookstoreCategories, bookstoreProducts } from "@/lib/public-catalog";
import { DEFAULT_CATEGORIES, SAMPLE_BOOKS, mapApiProduct } from "@/lib/products";

describe("book catalog mapping", () => {
  it("maps book metadata, MRP, and a generated cover", () => {
    const book = mapApiProduct({
      id: "book-1",
      slug: "indian-polity",
      name: "Indian Polity",
      author: "A. Reader",
      category: "polity",
      price_paise: 29900,
      mrp_paise: 49900,
      publisher: "Learning Press",
      isbn: "9780000000001",
      pages: 500,
      active: true,
    });

    expect(book.author).toBe("A. Reader");
    expect(book.mrp_paise).toBe(49900);
    expect(book.price_paise).toBe(29900);
    expect(book.images[0]).toMatch(/^data:image\/svg\+xml/);
    expect(book.pages).toBe(500);
  });

  it("ships with the core bookstore categories", () => {
    expect(DEFAULT_CATEGORIES.map((category) => category.slug)).toEqual(
      expect.arrayContaining(["current-affairs", "history", "polity", "competitive-exams"]),
    );
  });

  it("replaces a legacy jewelry catalog with sample book references", () => {
    const legacy = mapApiProduct({
      id: "old-1",
      slug: "serpentine-pendant",
      name: "Serpentine Pendant",
      category: "pendants",
      styles: ["snake"],
      price_paise: 34900,
    });

    const books = bookstoreProducts([legacy], true);
    expect(books).toHaveLength(SAMPLE_BOOKS.length);
    expect(books.every((book) => Boolean(book.author && book.isbn))).toBe(true);
    expect(books.some((book) => book.slug === "serpentine-pendant")).toBe(false);
  });

  it("removes legacy jewelry navigation categories", () => {
    const categories = bookstoreCategories([
      ...DEFAULT_CATEGORIES,
      { id: "old", slug: "pendants", name: "Pendants", description: "", active: true, sort_order: 99 },
    ]);

    expect(categories.some((category) => category.slug === "pendants")).toBe(false);
    expect(categories.some((category) => category.slug === "current-affairs")).toBe(true);
  });
});
