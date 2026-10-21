import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useCatalog } from "./catalog";

export interface CartLine {
  id: string;
  slug: string;
  finish: string;
  style: string;
  length: string;
  qty: number;
}

interface Ctx {
  lines: CartLine[];
  open: boolean;
  setOpen: (o: boolean) => void;
  add: (l: Omit<CartLine, "id">) => void;
  updateQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  count: number;
  subtotalUsd: number;
}

const CartContext = createContext<Ctx | null>(null);
const KEY = "snacelace-cart";

export function CartProvider({ children }: { children: ReactNode }) {
  const { getProduct } = useCatalog();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setLines(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(lines));
  }, [lines, loaded]);

  const add: Ctx["add"] = (l) => {
    const id = `${l.slug}|${l.finish}|${l.style}|${l.length}`;
    setLines((prev) => {
      const ex = prev.find((p) => p.id === id);
      if (ex) return prev.map((p) => (p.id === id ? { ...p, qty: Math.min(10, p.qty + l.qty) } : p));
      return [...prev, { ...l, id }];
    });
  };

  const subtotalUsd = lines.reduce((s, l) => s + (getProduct(l.slug)?.priceUsd ?? 0) * l.qty, 0);

  return (
    <CartContext.Provider
      value={{
        lines,
        open,
        setOpen,
        add,
        updateQty: (id, qty) =>
          setLines((p) => p.map((l) => (l.id === id ? { ...l, qty: Math.max(1, Math.min(10, qty)) } : l))),
        remove: (id) => setLines((p) => p.filter((l) => l.id !== id)),
        clear: () => setLines([]),
        count: lines.reduce((s, l) => s + l.qty, 0),
        subtotalUsd,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be inside CartProvider");
  return ctx;
}
