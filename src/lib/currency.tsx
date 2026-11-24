import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "AED", "CAD", "AUD", "MXN"] as const;
export type Currency = (typeof CURRENCIES)[number];

// Fallback rates (USD base). Replaced by live, daily-cached rates in the multi-currency phase.
export const FALLBACK_RATES: Record<Currency, number> = {
  USD: 1, EUR: 0.92, GBP: 0.79, INR: 83.5, AED: 3.67, CAD: 1.37, AUD: 1.52, MXN: 18.2,
};

export function convert(usd: number, currency: Currency, rates = FALLBACK_RATES) {
  return usd * (rates[currency] ?? 1);
}

export function formatPrice(usd: number, currency: Currency, rates = FALLBACK_RATES) {
  const value = convert(usd, currency, rates);
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "INR" || currency === "MXN" ? 0 : 2,
  }).format(value);
}

export function formatInrPaise(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Math.max(0, Math.round(Number(paise) || 0)) / 100);
}

interface Ctx {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  format: (usd: number) => string;
}
const CurrencyContext = createContext<Ctx | null>(null);
const KEY = "satwika-book-store-currency";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<Currency>("INR");
  useEffect(() => {
    const saved = localStorage.getItem(KEY) as Currency | null;
    if (saved && CURRENCIES.includes(saved)) setCurrencyState(saved);
  }, []);
  const setCurrency = (c: Currency) => {
    setCurrencyState(c);
    localStorage.setItem(KEY, c);
  };
  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, format: (u) => formatPrice(u, currency) }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be inside CurrencyProvider");
  return ctx;
}
