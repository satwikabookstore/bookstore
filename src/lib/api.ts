/**
 * Base URL for the Express API.
 * Local development defaults to the Express bookstore API on port 5000. This
 * avoids TanStack's built-in /api routes reading an older Supabase catalog
 * before the Vite proxy can forward the request.
 * Set it to the deployed API origin (no trailing slash) for the Cloudflare build.
 */
const CONFIGURED_API_BASE = String(import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
// Production uses the same origin as the web app. Keeping a production
// VITE_API_URL here can silently send admin requests to an older Express
// deployment while the current Vercel worker serves the UI.
const API_BASE = import.meta.env.DEV ? CONFIGURED_API_BASE || "http://localhost:5000" : "";

export function apiUrl(path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE + normalized;
}
