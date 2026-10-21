import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { fetchCatalogProducts, loadPublicProducts } from "./public-catalog";
import type { Product } from "./products";

interface CatalogCtx {
  products: Product[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getProduct: (slug: string) => Product | undefined;
}

const CatalogContext = createContext<CatalogCtx | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let source = "API";
      try {
        setProducts(await fetchCatalogProducts());
      } catch (apiError) {
        try {
          setProducts(await loadPublicProducts());
          source = "Supabase";
        } catch {
          throw apiError;
        }
      }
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
