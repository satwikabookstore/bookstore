import { createClient } from "@supabase/supabase-js";

export function hasSupabase() {
  if (String(process.env.DISABLE_SUPABASE || "").toLowerCase() === "true") return false;
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Service-role client — server only. Bypasses RLS for checkout writes. */
export function getServiceClient() {
  if (!hasSupabase()) return null;
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Anon client used only to verify user JWTs. */
export function getAuthClient() {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
