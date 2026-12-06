import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_COD_TERMS } from "./codPricing.js";
import { getServiceClient, hasSupabase } from "./supabase.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PATH = path.join(__dirname, "data", "settings.json");

export const SETTING_DEFAULTS = {
  cod_enabled: false,
  cod_advance_paise: 10000,
  cod_max_order_paise: null,
  free_shipping_threshold_paise: null,
  cod_terms: DEFAULT_COD_TERMS,
  cod_refund_before_ship: true,
  cod_refund_on_rto: false,
  store_name: "Satwika Book Store",
  business_contact: "",
  business_address: "",
  business_timezone: "Asia/Kolkata",
  business_currency: "INR",
  default_low_stock_threshold: 5,
  abandoned_checkout_after_minutes: 60,
  notification_low_stock_enabled: true,
  notification_order_enabled: true,
  packaging_expense_paise: 0,
};

const PUBLIC_KEYS = ["cod_enabled", "cod_advance_paise"];

function asBool(value, fallback) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0) return false;
  return fallback;
}

function asIntOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}
function asText(value, fallback, max = 300) { return String(value ?? fallback).trim().slice(0, max); }

export function normalizeSettings(raw = {}) {
  const max = asIntOrNull(raw.cod_max_order_paise);
  const free = asIntOrNull(raw.free_shipping_threshold_paise);
  const advance = asIntOrNull(raw.cod_advance_paise);
  return {
    cod_enabled: asBool(raw.cod_enabled, SETTING_DEFAULTS.cod_enabled),
    cod_advance_paise: advance == null ? SETTING_DEFAULTS.cod_advance_paise : Math.max(0, advance),
    cod_max_order_paise: max != null && max > 0 ? max : null,
    free_shipping_threshold_paise: free != null && free >= 0 ? free : null,
    cod_terms: String(raw.cod_terms || SETTING_DEFAULTS.cod_terms).trim().slice(0, 300) || SETTING_DEFAULTS.cod_terms,
    cod_refund_before_ship: asBool(raw.cod_refund_before_ship, true),
    cod_refund_on_rto: asBool(raw.cod_refund_on_rto, false),
    store_name: asText(raw.store_name, SETTING_DEFAULTS.store_name, 120),
    business_contact: asText(raw.business_contact, "", 120),
    business_address: asText(raw.business_address, "", 500),
    business_timezone: asText(raw.business_timezone, SETTING_DEFAULTS.business_timezone, 80),
    business_currency: asText(raw.business_currency, SETTING_DEFAULTS.business_currency, 10),
    default_low_stock_threshold: Math.max(0, asIntOrNull(raw.default_low_stock_threshold) ?? SETTING_DEFAULTS.default_low_stock_threshold),
    abandoned_checkout_after_minutes: Math.max(5, asIntOrNull(raw.abandoned_checkout_after_minutes) ?? SETTING_DEFAULTS.abandoned_checkout_after_minutes),
    notification_low_stock_enabled: asBool(raw.notification_low_stock_enabled, true),
    notification_order_enabled: asBool(raw.notification_order_enabled, true),
    packaging_expense_paise: Math.max(0, asIntOrNull(raw.packaging_expense_paise) ?? 0),
  };
}

function readLocal() {
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8")));
  } catch {
    return normalizeSettings(SETTING_DEFAULTS);
  }
}

function writeLocal(settings) {
  fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(settings, null, 2), "utf8");
}

let warned = false;

export async function getSettings() {
  if (!hasSupabase()) return readLocal();
  try {
    const sb = getServiceClient();
    const { data, error } = await sb.from("store_settings").select("key,value");
    if (error) throw error;
    const raw = {};
    for (const row of data || []) raw[row.key] = row.value;
    return normalizeSettings({ ...SETTING_DEFAULTS, ...raw });
  } catch (err) {
    if (!warned) {
      console.error("[settings] using defaults", err?.message || "unavailable");
      warned = true;
    }
    return normalizeSettings(SETTING_DEFAULTS);
  }
}

export function publicCodSettings(settings) {
  return {
    cod_enabled: settings.cod_enabled,
    cod_advance_paise: settings.cod_advance_paise,
    cod_terms: settings.cod_terms,
  };
}

export async function updateSettings(patch) {
  const current = await getSettings();
  const next = normalizeSettings({ ...current, ...patch });
  if (next.cod_advance_paise < 100) {
    throw Object.assign(new Error("COD advance must be at least ₹1"), { status: 400 });
  }
  if (next.cod_max_order_paise != null && next.cod_max_order_paise <= next.cod_advance_paise) {
    throw Object.assign(new Error("COD maximum must be above the advance"), { status: 400 });
  }
  if (next.cod_terms.length < 10) {
    throw Object.assign(new Error("COD terms need at least 10 characters"), { status: 400 });
  }

  if (!hasSupabase()) {
    writeLocal(next);
    return next;
  }

  const sb = getServiceClient();
  const rows = Object.entries(next).map(([key, value]) => ({ key, value }));
  const { error } = await sb.from("store_settings").upsert(rows, { onConflict: "key" });
  if (error) {
    const missing = /store_settings|schema cache|does not exist/i.test(error.message || "");
    throw Object.assign(
      new Error(
        missing
          ? "Settings table is missing. Run supabase/migrations/004_cod_advance.sql in the Supabase SQL editor."
          : error.message,
      ),
      { status: missing ? 503 : 400 },
    );
  }
  return next;
}

export { PUBLIC_KEYS };
