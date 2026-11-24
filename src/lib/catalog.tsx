import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  fetchCatalogCategories,
  fetchCatalogProducts,
  fetchPublicReviews,
  loadPublicCategories,
  loadPublicProducts,
  loadPublicReviews,
  type PublicReview,
} from "./public-catalog";
import { DEFAULT_CATEGORIES, type BookCategory, type Product, type Review } from "./products";

interface CatalogCtx {
  products: Product[];
  categories: BookCategory[];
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
  const [categories, setCategories] = useState<BookCategory[]>(DEFAULT_CATEGORIES);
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
      const enriched = await withDatabaseReviews(products);
      setProducts(enriched);
      try {
        let nextCategories: BookCategory[];
        try {
          nextCategories = await fetchCatalogCategories();
        } catch {
          nextCategories = await loadPublicCategories();
        }
        setCategories(nextCategories.length ? nextCategories : deriveCategories(enriched));
      } catch {
        setCategories(deriveCategories(enriched));
      }
      console.info(`Products source: ${source}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
      setProducts([]);
      setCategories(DEFAULT_CATEGORIES);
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
      categories,
      loading,
      error,
      refresh,
      getProduct: (slug: string) => products.find((p) => p.slug === slug),
    }),
    [products, categories, loading, error, refresh],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

function deriveCategories(products: Product[]): BookCategory[] {
  const defaults = new Map(DEFAULT_CATEGORIES.map((category) => [category.slug, category]));
  const slugs = [...new Set(products.map((product) => product.category).filter(Boolean))];
  if (!slugs.length) return DEFAULT_CATEGORIES;
  return slugs.map((slug, index) => {
    const known = defaults.get(slug);
    return known ?? {
      id: slug,
      slug,
      name: slug
        .split("-")
        .filter(Boolean)
        .map((part) => part[0]?.toUpperCase() + part.slice(1))
        .join(" "),
      description: "",
      active: true,
      sort_order: index + 1,
    };
  });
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
