/** Empty VITE_API_URL keeps the path relative so the Vite dev proxy can forward /api. */
export function apiUrl(path) {
  const base = String(import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return base + normalized;
}
