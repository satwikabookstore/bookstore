/**
 * Base URL for the Express API.
 * Leave VITE_API_URL empty in local dev so requests stay relative and the Vite proxy handles /api.
 * Set it to the deployed API origin (no trailing slash) for the Cloudflare build.
 */
const API_BASE = String(import.meta.env["VITE_API_URL"] || "").replace(/\/$/, "");

export function apiUrl(path: string) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE + normalized;
}
