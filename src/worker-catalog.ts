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
    headers: { "content-type": "application/json; charset=utf-8" },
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
const WORLDWIDE_SHIPPING_USD = 8;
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

function codOffer(orderTotal: number | null) {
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
          ? "Enter a 6-digit PIN to see Cash on Delivery."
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
export function worldwideShippingQuote(subtotalPaise: number | null) {
  const threshold = paiseFromUsd(FREE_SHIPPING_USD);
  const flat = paiseFromUsd(WORLDWIDE_SHIPPING_USD);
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
    etd: null,
    estimated_delivery_days: null,
    rate_paise: flat,
    shipping_charge_paise: shipping,
    charge_known: true,
    free_shipping: Boolean(free),
    free_shipping_threshold_paise: threshold,
    ...(subtotal == null ? {} : { subtotal_paise: subtotal, order_total_paise: orderTotal }),
    cod_checkout: codOffer(orderTotal),
  };
}

async function cartSubtotalPaise(body: unknown, env: unknown) {
  const config = publicSupabaseFromEnv(env);
  const lines = cartLines(body);
  if (!config || lines.length === 0) return null;
  const products = await restGet(
    config,
    "products?select=slug,price_paise&active=eq.true",
  );
  const prices = new Map<string, number>();
  for (const product of products) {
    const slug = product["slug"];
    const price = Number(product["price_paise"]);
    if (typeof slug === "string" && Number.isFinite(price)) prices.set(slug, price);
  }
  let total = 0;
  let matched = false;
  for (const line of lines) {
    const slug = typeof line.productId === "string" ? line.productId : line.slug;
    if (typeof slug !== "string" || !prices.has(slug)) continue;
    const qty = Math.min(10, Math.max(1, Math.round(Number(line.qty) || 1)));
    total += (prices.get(slug) ?? 0) * qty;
    matched = true;
  }
  return matched ? total : null;
}

async function shippingRatesResponse(request: Request, env: unknown) {
  let body: unknown = {};
  if (request.method === "POST") {
    body = await request.json().catch(() => ({}));
  } else {
    const url = new URL(request.url);
    body = { pincode: url.searchParams.get("pincode") || "" };
  }
  try {
    const subtotal = await cartSubtotalPaise(body, env);
    return json(worldwideShippingQuote(subtotal));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not price shipping";
    console.error("[worker-shipping]", message);
    return json(worldwideShippingQuote(null));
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
