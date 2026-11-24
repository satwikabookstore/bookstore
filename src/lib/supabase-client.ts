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

const DEV_TOKEN_KEY = "satwika-book-store-admin-dev-token";
const SESSION_KEY = "satwika-book-store-admin-session";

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

export async function getCustomerSession(): Promise<Session | null> {
  if (!isBrowser()) return null;
  const sb = getSupabaseBrowser();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function customerSignIn(email: string, password: string) {
  const sb = getSupabaseBrowser();
  if (!sb) throw new Error("Customer login is unavailable until Supabase is configured.");
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function customerSignUp(email: string, password: string, name: string) {
  const sb = getSupabaseBrowser();
  if (!sb) throw new Error("Customer registration is unavailable until Supabase is configured.");
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { name: name.trim() } },
  });
  if (error) throw error;
  return data;
}

export async function customerSignOut() {
  const sb = getSupabaseBrowser();
  if (sb) await sb.auth.signOut();
}

/** Normalise an Indian mobile number to E.164 (+91XXXXXXXXXX). Returns null if invalid. */
export function toIndianE164(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const national = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

export async function sendPhoneOtp(phoneE164: string) {
  const sb = getSupabaseBrowser();
  if (!sb) throw new Error("Login is unavailable until Supabase is configured.");
  const { error } = await sb.auth.signInWithOtp({ phone: phoneE164, options: { channel: "sms" } });
  if (error) throw error;
}

export async function verifyPhoneOtp(phoneE164: string, token: string) {
  const sb = getSupabaseBrowser();
  if (!sb) throw new Error("Login is unavailable until Supabase is configured.");
  const { data, error } = await sb.auth.verifyOtp({ phone: phoneE164, token, type: "sms" });
  if (error) throw error;
  return data.session;
}

export function onCustomerAuthChange(cb: (session: Session | null) => void) {
  const sb = getSupabaseBrowser();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}
