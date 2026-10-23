type PublicSupabase = { url: string; key: string };

function readEnvValue(env: unknown, name: string) {
  if (!env || typeof env !== "object" || !(name in env)) return "";
  const value = (env as Record<string, unknown>)[name];
  return typeof value === "string" ? value.trim() : "";
}

/** Dot access so Vite inlines the public build variables into the worker. */
function viteSupabaseUrl() {
  return String(import.meta.env.VITE_SUPABASE_URL || "").trim();
}

function viteSupabaseAnonKey() {
  return String(import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
}

/** Public URL and anon key only. Never read a service-role key here. */
export function publicSupabaseFromEnv(env: unknown): PublicSupabase | null {
  const url = (
    readEnvValue(env, "VITE_SUPABASE_URL") ||
    readEnvValue(env, "SUPABASE_URL") ||
    viteSupabaseUrl()
  )
    .trim()
    .replace(/\/$/, "");
  const key =
    readEnvValue(env, "VITE_SUPABASE_ANON_KEY") ||
    readEnvValue(env, "SUPABASE_ANON_KEY") ||
    viteSupabaseAnonKey();
  if (!url || !key) return null;
  return { url, key };
}

async function restGet(config: PublicSupabase, query: string) {
  const response = await fetch(`${config.url}/rest/v1/${query}`, {
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error("Supabase catalog request failed");
  }
  return response.json() as Promise<Record<string, unknown>[]>;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function joinedProduct(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") return null;
  const product = row as Record<string, unknown>;
  const slug = product["slug"];
  const name = product["name"];
  return {
    slug: typeof slug === "string" ? slug : null,
    name: typeof name === "string" ? name : null,
  };
}

const INR_PER_USD = 83.5;
const FREE_SHIPPING_USD = 75;
/** Used when Delhivery is not configured or its quote fails. ₹800. */
const FALLBACK_SHIPPING_PAISE = 80000;
const COD_ADVANCE_PAISE = 10000;
const COD_TERMS = "I agree the advance is non-refundable if I refuse delivery";

function paiseFromUsd(usd: number) {
  return Math.round(usd * INR_PER_USD * 100);
}

type CartLine = { productId?: unknown; slug?: unknown; qty?: unknown };

function cartLines(body: unknown): CartLine[] {
  if (!body || typeof body !== "object") return [];
  const cart = (body as { cart?: unknown }).cart;
  return Array.isArray(cart) ? (cart as CartLine[]) : [];
}

function codOffer(orderTotal: number | null, pinReady = false) {
  const advance = COD_ADVANCE_PAISE;
  if (orderTotal == null || orderTotal <= advance) {
    return {
      offered: false,
      enabled: true,
      advance_paise: advance,
      balance_due_paise: 0,
      order_total_paise: orderTotal ?? 0,
      terms: COD_TERMS,
      message:
        orderTotal == null
          ? pinReady
            ? "Cash on Delivery will appear once the bag total is confirmed."
            : "Enter a 6-digit PIN to see Cash on Delivery."
          : "This order is paid in full because it is within the advance.",
    };
  }
  return {
    offered: true,
    enabled: true,
    advance_paise: advance,
    balance_due_paise: orderTotal - advance,
    order_total_paise: orderTotal,
    terms: COD_TERMS,
    message: null,
  };
}

/** Flat worldwide quote. Delhivery coverage is not required to accept the order. */
export function worldwideShippingQuote(subtotalPaise: number | null, pinReady = false) {
  const threshold = paiseFromUsd(FREE_SHIPPING_USD);
  const flat = FALLBACK_SHIPPING_PAISE;
  const known = subtotalPaise != null && Number.isFinite(subtotalPaise);
  const subtotal = known ? Math.max(0, Math.round(subtotalPaise)) : null;
  const free = subtotal != null && subtotal >= threshold;
  const shipping = subtotal == null ? flat : free ? 0 : flat;
  const orderTotal = subtotal == null ? null : subtotal + shipping;
  return {
    ok: true,
    serviceable: true,
    delhivery_serviceable: false,
    prepaid: true,
    cod: orderTotal != null && orderTotal > COD_ADVANCE_PAISE,
    courier_name: "Worldwide shipping",
    etd: "5–8 business days",
    estimated_delivery_days: 7,
    rate_paise: flat,
    shipping_charge_paise: shipping,
    charge_known: true,
    free_shipping: Boolean(free),
    free_shipping_threshold_paise: threshold,
    ...(subtotal == null ? {} : { subtotal_paise: subtotal, order_total_paise: orderTotal }),
    cod_checkout: codOffer(orderTotal, pinReady),
  };
}

async function cartShippingInput(body: unknown, env: unknown) {
  const config = publicSupabaseFromEnv(env);
  const lines = cartLines(body);
  if (!config || lines.length === 0) return { subtotalPaise: null as number | null, weightGrams: 200 };
  const products = await restGet(
    config,
    "products?select=id,slug,price_paise&active=eq.true",
  );
  const prices = new Map<string, number>();
  for (const product of products) {
    const price = Number(product["price_paise"]);
    if (!Number.isFinite(price)) continue;
    const slug = product["slug"];
    const id = product["id"];
    if (typeof slug === "string" && slug) prices.set(slug, price);
    if (typeof id === "string" && id) prices.set(id, price);
  }
  let total = 0;
  let matched = false;
  for (const line of lines) {
    const key = typeof line.productId === "string" ? line.productId : line.slug;
    if (typeof key !== "string" || !prices.has(key)) continue;
    const qty = Math.min(10, Math.max(1, Math.round(Number(line.qty) || 1)));
    total += (prices.get(key) ?? 0) * qty;
    matched = true;
  }
  if (!matched) {
    console.error("[shipping/rates] cart lines did not match any active product", lines.length);
  }
  return {
    subtotalPaise: matched ? total : null,
    weightGrams: 200,
  };
}

function serverEnv(env: unknown, name: string) {
  return readEnvValue(env, name) || readProcessEnv(name);
}

function readProcessEnv(name: string) {
  try {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

function destinationPin(body: unknown) {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  const address = record["address"] && typeof record["address"] === "object"
    ? (record["address"] as Record<string, unknown>)
    : {};
  const customer = record["customer"] && typeof record["customer"] === "object"
    ? (record["customer"] as Record<string, unknown>)
    : {};
  const nested = customer["address"] && typeof customer["address"] === "object"
    ? (customer["address"] as Record<string, unknown>)
    : {};
  const raw = record["pincode"] ?? address["postal"] ?? address["pincode"] ?? nested["postal"] ?? nested["pincode"] ?? "";
  return String(raw).replace(/\D/g, "").slice(0, 6);
}

function redact(value: string) {
  return value.replace(/Token\s+\S+/gi, "Token [redacted]").slice(0, 500);
}

function saysUnserviceable(value: string) {
  return /unserviceable|not serviceable|non[-\s]?serviceable|invalid pin|pin\s*codes?\s+(is\s+)?(not|invalid)|no service/i.test(value);
}

function formatEta(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value.trim();
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(parsed));
}

function unserviceableQuote() {
  return {
    ok: true,
    serviceable: false,
    delhivery_serviceable: false,
    prepaid: false,
    cod: false,
    courier_name: "Delhivery",
    etd: null,
    estimated_delivery_days: null,
    charge_known: false,
    error: "Delhivery does not deliver to this PIN code",
  };
}

function delhiveryQuote(subtotalPaise: number | null, ratePaise: number, etd: string | null, pinReady = false) {
  const known = subtotalPaise != null && Number.isFinite(subtotalPaise);
  const subtotal = known ? Math.max(0, Math.round(subtotalPaise)) : null;
  const shipping = Math.max(0, Math.round(ratePaise));
  const orderTotal = subtotal == null ? null : subtotal + shipping;
  return {
    ok: true,
    serviceable: true,
    delhivery_serviceable: true,
    prepaid: true,
    cod: orderTotal != null && orderTotal > COD_ADVANCE_PAISE,
    courier_name: "Delhivery",
    etd,
    estimated_delivery_days: null,
    rate_paise: shipping,
    shipping_charge_paise: shipping,
    charge_known: true,
    free_shipping: shipping === 0,
    ...(subtotal == null ? {} : { subtotal_paise: subtotal, order_total_paise: orderTotal }),
    cod_checkout: codOffer(orderTotal, pinReady),
  };
}

/** Delhivery invoice charge, or the ₹800 fallback when the token or request fails. */
export async function quoteShippingRates(pincode: string, subtotalPaise: number | null, env: unknown, weightGrams = 200) {
  const pin = String(pincode || "").replace(/\D/g, "").slice(0, 6);
  const pinReady = pin.length === 6;
  if (!pinReady) return worldwideShippingQuote(subtotalPaise, false);

  const token = serverEnv(env, "DELHIVERY_API_TOKEN");
  const origin = (serverEnv(env, "DELHIVERY_PICKUP_PINCODE") || "560102").replace(/\D/g, "").slice(0, 6);
  if (!token || origin.length !== 6) {
    console.error("[shipping/rates] DELHIVERY_API_TOKEN or DELHIVERY_PICKUP_PINCODE is missing; using ₹800 fallback");
    return worldwideShippingQuote(subtotalPaise, pinReady);
  }

  const mode = serverEnv(env, "DELHIVERY_ENV").toLowerCase() === "staging" ? "staging" : "production";
  const base = mode === "staging" ? "https://staging-express.delhivery.com" : "https://track.delhivery.com";
  const params = new URLSearchParams({
    md: "S",
    ss: "Delivered",
    d_pin: pin,
    o_pin: origin,
    cgm: String(Math.max(1, Math.round(weightGrams) || 200)),
    pt: "Pre-paid",
    cod: "0",
  });

  try {
    const response = await fetch(`${base}/api/kinko/v1/invoice/charges/.json?${params}`, {
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json",
      },
    });
    const text = await response.text();
    const safe = redact(text);
    if (saysUnserviceable(safe)) return unserviceableQuote();
    if (!response.ok) {
      console.error("[shipping/rates] Delhivery invoice/charges failed", response.status, safe);
      return worldwideShippingQuote(subtotalPaise, pinReady);
    }

    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      console.error("[shipping/rates] Delhivery returned invalid JSON", error, safe);
      return worldwideShippingQuote(subtotalPaise, pinReady);
    }
    if (Array.isArray(data) && data.length === 0) return unserviceableQuote();

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== "object") {
      console.error("[shipping/rates] Delhivery response had no charge row", safe);
      return worldwideShippingQuote(subtotalPaise, pinReady);
    }
    const record = row as Record<string, unknown>;
    const amount = Number(record["total_amount"]);
    const eta = formatEta(record["expected_delivery_date"] ?? record["expected_delivery"] ?? record["etd"]);
    if (!Number.isFinite(amount) || amount < 0) {
      console.error("[shipping/rates] Delhivery response missing total_amount", safe);
      return worldwideShippingQuote(subtotalPaise, pinReady);
    }
    return delhiveryQuote(subtotalPaise, Math.round(amount * 100), eta, pinReady);
  } catch (error) {
    console.error("[shipping/rates] Delhivery request failed", error);
    return worldwideShippingQuote(subtotalPaise, pinReady);
  }
}

async function shippingRatesResponse(request: Request, env: unknown) {
  let body: unknown = {};
  if (request.method === "POST") {
    body = await request.json().catch(() => ({}));
  } else {
    const url = new URL(request.url);
    body = { pincode: url.searchParams.get("pincode") || "" };
  }
  let subtotal: number | null = null;
  let weightGrams = 200;
  try {
    const priced = await cartShippingInput(body, env);
    subtotal = priced.subtotalPaise;
    weightGrams = priced.weightGrams;
  } catch (error) {
    console.error("[shipping/rates] catalog subtotal failed", error);
  }
  try {
    return json(await quoteShippingRates(destinationPin(body), subtotal, env, weightGrams));
  } catch (error) {
    console.error("[shipping/rates]", error);
    return json(worldwideShippingQuote(subtotal));
  }
}

/** Answer catalog and shipping on the worker when Express is not deployed. */
export async function publicCatalogResponse(request: Request, env: unknown): Promise<Response | null> {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/shipping/rates" && (request.method === "GET" || request.method === "POST")) {
    return shippingRatesResponse(request, env);
  }
  if (request.method !== "GET") return null;
  if (pathname !== "/api/products" && pathname !== "/api/reviews") return null;

  const config = publicSupabaseFromEnv(env);
  if (!config) return json({ ok: false, error: "Could not load catalog" }, 502);

  try {
    if (pathname === "/api/products") {
      const products = await restGet(
        config,
        "products?select=id,slug,name,description,tagline,price_paise,stock,category,image_url,finishes,styles,lengths,active&active=eq.true&order=name.asc",
      );
      return json({ ok: true, products });
    }

    const rows = await restGet(
      config,
      "reviews?select=id,customer_name,city,rating,body,image_url,product_id,source,verified,review_date,products(slug,name)&published=eq.true&permission=eq.true&order=review_date.desc",
    );
    const reviews = rows.map((row) => {
      const product = joinedProduct(row["products"]);
      const rating = Number(row["rating"] || 0);
      return {
        id: row["id"],
        customer_name: row["customer_name"],
        city: row["city"],
        rating,
        body: row["body"],
        image_url: row["image_url"],
        product_id: row["product_id"],
        source: row["source"],
        verified: row["verified"],
        review_date: row["review_date"],
        product_slug: product?.slug ?? null,
        product_name: product?.name ?? null,
      };
    });
    const count = reviews.length;
    const average = count
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / count) * 10) / 10
      : 0;
    return json({ ok: true, reviews, count, average });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load catalog";
    console.error("[worker-catalog]", message);
    return json({ ok: false, error: "Could not load catalog" }, 502);
  }
}
