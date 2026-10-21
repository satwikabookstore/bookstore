const INDIA_TIMEZONES = new Set(["Asia/Kolkata", "Asia/Calcutta"]);

/** Fast client-side hints (no network). */
export function guessIndiaFromBrowser(): boolean {
  if (typeof window === "undefined") return false;

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && INDIA_TIMEZONES.has(tz)) return true;
  } catch {
    /* ignore */
  }

  const langs = [navigator.language, ...(navigator.languages ?? [])].map((l) => l.toLowerCase());
  if (langs.some((l) => l === "hi" || l.startsWith("hi-") || l.endsWith("-in") || l.includes("-in"))) {
    return true;
  }

  return false;
}

/** Confirm India via IP when possible (used to promote Google Pay). */
export async function detectIsIndia(): Promise<boolean> {
  if (guessIndiaFromBrowser()) return true;

  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://ipapi.co/json/", { signal: ctrl.signal });
    window.clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as { country_code?: string };
    return data.country_code === "IN";
  } catch {
    return false;
  }
}

export function isIndiaCountryName(country: string) {
  const c = country.trim().toLowerCase();
  return c === "india" || c === "in" || c === "bharat";
}
