import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { fetchCatalogProducts, fetchPublicReviews, loadPublicProducts, loadPublicReviews, type PublicReview } from "./public-catalog";
import type { Product, Review } from "./products";

interface CatalogCtx {
  products: Product[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getProduct: (slug: string) => Product | undefined;
}

const CatalogContext = createContext<CatalogCtx | null>(null);

function asReviews(rows: PublicReview[], product: Product): Review[] {
  return rows
    .filter((row) => row.product_slug === product.slug || (row.product_id && row.product_id === product.id))
    .map((row) => ({
      id: row.id,
      name: row.customer_name,
      rating: row.rating,
      title: "",
      body: row.body,
      date: row.review_date,
      verified: row.verified,
      photo: row.image_url || undefined,
    }));
}

async function withDatabaseReviews(products: Product[]): Promise<Product[]> {
  let reviews: PublicReview[] = [];
  try {
    reviews = (await fetchPublicReviews()).reviews;
  } catch {
    try {
      reviews = (await loadPublicReviews()).reviews;
    } catch {
      reviews = [];
    }
  }
  return products.map((product) => {
    const attached = asReviews(reviews, product);
    if (!attached.length) return { ...product, reviews: [] };
    const average = attached.reduce((sum, review) => sum + review.rating, 0) / attached.length;
    return { ...product, reviews: attached, rating: Math.round(average * 10) / 10 };
  });
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let source = "API";
      let products: Product[];
      try {
        products = await fetchCatalogProducts();
      } catch (apiError) {
        try {
          products = await loadPublicProducts();
          source = "Supabase";
        } catch {
          throw apiError;
        }
      }
      setProducts(await withDatabaseReviews(products));
      console.info(`Products source: ${source}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({
      products,
      loading,
      error,
      refresh,
      getProduct: (slug: string) => products.find((p) => p.slug === slug),
    }),
    [products, loading, error, refresh],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error("useCatalog must be inside CatalogProvider");
  return ctx;
}

/** Safe lookup for cart/components that may render before catalog loads. */
export function useProduct(slug: string) {
  const { getProduct, loading } = useCatalog();
  return { product: getProduct(slug), loading };
}
