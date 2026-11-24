import { apiUrl } from "@/lib/api";
import {
  DEFAULT_CATEGORIES,
  SAMPLE_BOOKS,
  mapApiProduct,
  type BookCategory,
  type Product,
} from "@/lib/products";
import { getSupabaseBrowser } from "@/lib/supabase-client";

export type PublicReview = {
  id: string;
  customer_name: string;
  city: string;
  rating: number;
  body: string;
  image_url: string;
  product_id?: string | null;
  product_slug?: string | null;
  product_name?: string | null;
  source: string;
  verified: boolean;
  review_date: string;
};

type ReviewJoin = { slug?: string | null; name?: string | null } | null;

const LEGACY_CATEGORY_SLUGS = new Set([
  "choker",
  "chokers",
  "chain",
  "chains",
  "pendant",
  "pendants",
  "layered",
  "necklace",
  "necklaces",
  "bracelet",
  "bracelets",
  "ring",
  "rings",
]);

const LEGACY_PRODUCT_SLUGS = new Set([
  "snakelace",
  "serpentine-pendant",
  "herringbone-silver",
  "twin-coil-layered",
  "cobra-choker",
  "ouroboros-medallion",
  "serpent-lariat",
]);

function normalizedSlug(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function isLegacyJewelry(product: Product) {
  const category = normalizedSlug(product.category);
  const slug = normalizedSlug(product.slug);
  const hasJewelryOptions = product.finishes.length > 0 || product.styles.length > 0 || product.lengths.length > 0;
  const hasBookMetadata = Boolean(product.author || product.publisher || product.isbn || product.pages > 0);
  return LEGACY_CATEGORY_SLUGS.has(category) || LEGACY_PRODUCT_SLUGS.has(slug) || (hasJewelryOptions && !hasBookMetadata);
}

/** Prevent an unmigrated jewelry database from leaking into the bookstore UI. */
export function bookstoreProducts(rows: Product[], allowReferenceCatalog = import.meta.env.DEV) {
  const books = rows.filter((product) => !isLegacyJewelry(product));
  if (books.length || rows.length === 0) return books;
  if (allowReferenceCatalog) return SAMPLE_BOOKS;
  throw new Error("Book catalog migration required. Apply supabase/migrations/007_bookstore_catalog.sql.");
}

export function bookstoreCategories(rows: BookCategory[], allowReferenceCatalog = import.meta.env.DEV) {
  const categories = rows.filter((category) => !LEGACY_CATEGORY_SLUGS.has(normalizedSlug(category.slug)));
  if (categories.length || rows.length === 0) return categories;
  if (allowReferenceCatalog) return DEFAULT_CATEGORIES;
  throw new Error("Book category migration required. Apply supabase/migrations/007_bookstore_catalog.sql.");
}

function joinedProduct(value: ReviewJoin | ReviewJoin[] | undefined): ReviewJoin {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function reviewStats(reviews: PublicReview[]) {
  if (!reviews.length) return { count: 0, average: 0 };
  const sum = reviews.reduce((total, review) => total + Number(review.rating || 0), 0);
  return {
    count: reviews.length,
    average: Math.round((sum / reviews.length) * 10) / 10,
  };
}

async function readJson(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("API returned a non-JSON response");
  }
}

/** Active products via the anon key. RLS must allow public SELECT where active = true. */
export async function loadPublicProducts(): Promise<Product[]> {
  const sb = getSupabaseBrowser();
  if (!sb) {
    throw new Error("Catalog API is unavailable and the public Supabase catalog is not configured");
  }
  const { data, error } = await sb
    .from("products")
    .select("*")
    .eq("active", true)
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return bookstoreProducts((data || []).map((row) => mapApiProduct(row as Record<string, unknown>)));
}

/** Active, admin-managed book categories via the public Supabase key. */
export async function loadPublicCategories(): Promise<BookCategory[]> {
  const sb = getSupabaseBrowser();
  if (!sb) {
    throw new Error("Categories API is unavailable and public Supabase is not configured");
  }
  const { data, error } = await sb
    .from("categories")
    .select("id, slug, name, description, active, sort_order, created_at")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return bookstoreCategories((data || []).map((row) => ({
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description || ""),
    active: row.active !== false,
    sort_order: Number(row.sort_order || 0),
    created_at: row.created_at ? String(row.created_at) : null,
  })));
}

/** Published reviews the store already treats as public: published and permission granted. */
export async function loadPublicReviews(): Promise<{
  reviews: PublicReview[];
  count: number;
  average: number;
}> {
  const sb = getSupabaseBrowser();
  if (!sb) {
    throw new Error("Reviews API is unavailable and the public Supabase catalog is not configured");
  }
  const { data, error } = await sb
    .from("reviews")
    .select("id, customer_name, city, rating, body, image_url, product_id, source, verified, review_date, products(slug, name)")
    .eq("published", true)
    .eq("permission", true)
    .order("review_date", { ascending: false });
  if (error) throw new Error(error.message);
  const reviews: PublicReview[] = (data || []).map((row) => {
    const product = joinedProduct(row.products as ReviewJoin | ReviewJoin[]);
    return {
      id: String(row.id),
      customer_name: String(row.customer_name || ""),
      city: String(row.city || ""),
      rating: Number(row.rating || 0),
      body: String(row.body || ""),
      image_url: String(row.image_url || ""),
      product_id: row.product_id ? String(row.product_id) : null,
      product_slug: product?.slug ?? null,
      product_name: product?.name ?? null,
      source: String(row.source || "website"),
      verified: Boolean(row.verified),
      review_date: String(row.review_date || ""),
    };
  });
  return { reviews, ...reviewStats(reviews) };
}

export async function fetchCatalogProducts(): Promise<Product[]> {
  const res = await fetch(apiUrl("/api/products"), { cache: "no-store" });
  const data = await readJson(res);
  if (!res.ok) throw new Error(String(data["error"] || "Failed to load products"));
  const rows = Array.isArray(data["products"]) ? data["products"] : [];
  return bookstoreProducts(rows.map((row) => mapApiProduct(row as Record<string, unknown>)));
}

export async function fetchCatalogCategories(): Promise<BookCategory[]> {
  const res = await fetch(apiUrl("/api/categories"), { cache: "no-store" });
  const data = await readJson(res);
  if (!res.ok) throw new Error(String(data["error"] || "Failed to load categories"));
  const rows = Array.isArray(data["categories"]) ? data["categories"] : [];
  return bookstoreCategories(rows.map((row) => {
    const value = row as Record<string, unknown>;
    return {
      id: String(value.id ?? value.slug ?? ""),
      slug: String(value.slug ?? ""),
      name: String(value.name ?? "Category"),
      description: String(value.description ?? ""),
      active: value.active !== false,
      sort_order: Number(value.sort_order ?? 0),
      created_at: value.created_at ? String(value.created_at) : null,
    } satisfies BookCategory;
  }));
}

export async function fetchPublicReviews(): Promise<{
  reviews: PublicReview[];
  count: number;
  average: number;
}> {
  const res = await fetch(apiUrl("/api/reviews"));
  const data = await readJson(res);
  if (!res.ok) throw new Error(String(data["error"] || "Failed to load reviews"));
  const reviews = (Array.isArray(data["reviews"]) ? data["reviews"] : []) as PublicReview[];
  return {
    reviews,
    count: Number(data["count"] || reviews.length || 0),
    average: Number(data["average"] || 0),
  };
}
