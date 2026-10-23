import { apiUrl } from "@/lib/api";
import { mapApiProduct, type Product } from "@/lib/products";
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
    .select("id, slug, name, description, tagline, price_paise, stock, category, image_url, finishes, styles, lengths, active")
    .eq("active", true)
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapApiProduct(row as Record<string, unknown>));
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
  return rows.map((row) => mapApiProduct(row as Record<string, unknown>));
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
