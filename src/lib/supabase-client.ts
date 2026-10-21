import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

function isBrowser() {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

function supabaseUrl() {
  return String(import.meta.env.VITE_SUPABASE_URL || "").trim();
}

function supabaseAnonKey() {
  return String(import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
}

export function hasSupabaseBrowser() {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}

export function getSupabaseBrowser() {
  if (!isBrowser() || !hasSupabaseBrowser()) return null;
  if (!client) {
    client = createClient(supabaseUrl(), supabaseAnonKey());
  }
  return client;
}

const DEV_TOKEN_KEY = "snacelace-admin-dev-token";
const SESSION_KEY = "snacelace-admin-session";

export function getDevAdminToken() {
  if (!isBrowser()) return null;
  return localStorage.getItem(DEV_TOKEN_KEY);
}

export function setDevAdminToken(token: string | null) {
  if (!isBrowser()) return;
  if (!token) localStorage.removeItem(DEV_TOKEN_KEY);
  else localStorage.setItem(DEV_TOKEN_KEY, token);
}

export async function getAdminAccessToken(): Promise<string | null> {
  if (!isBrowser()) return null;
  const sb = getSupabaseBrowser();
  if (sb) {
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  }
  return getDevAdminToken();
}

export async function getAdminSession(): Promise<Session | null> {
  if (!isBrowser()) return null;
  const sb = getSupabaseBrowser();
  if (!sb) {
    const tok = getDevAdminToken();
    if (!tok) return null;
    return {
      access_token: tok,
      refresh_token: "",
      expires_in: 3600,
      token_type: "bearer",
      user: { id: "dev-admin", email: "admin@localhost" } as Session["user"],
    };
  }
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function adminSignIn(email: string, password: string) {
  if (!isBrowser()) {
    throw new Error("Sign-in is only available in the browser");
  }
  const sb = getSupabaseBrowser();
  if (!sb) {
    const expected = import.meta.env.VITE_ADMIN_DEV_TOKEN as string | undefined;
    if (expected && password === expected) {
      setDevAdminToken(expected);
      localStorage.setItem(SESSION_KEY, email);
      return { ok: true as const };
    }
    throw new Error(
      "Supabase not configured in the browser. Restart the storefront after setting VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY in .env (or use VITE_ADMIN_DEV_TOKEN as the password for local admin).",
    );
  }
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { ok: true as const };
}

export async function adminSignOut() {
  if (!isBrowser()) return;
  const sb = getSupabaseBrowser();
  if (sb) await sb.auth.signOut();
  setDevAdminToken(null);
  localStorage.removeItem(SESSION_KEY);
}
