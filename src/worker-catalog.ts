type PublicSupabase = { url: string; key: string };

function readEnvValue(env: unknown, name: string) {
  if (!env || typeof env !== "object" || !(name in env)) return "";
  const value = (env as Record<string, unknown>)[name];
  return typeof value === "string" ? value.trim() : "";
}

/** Public URL and anon key only. Never read a service-role key here. */
export function publicSupabaseFromEnv(env: unknown): PublicSupabase | null {
  const url = (
    readEnvValue(env, "VITE_SUPABASE_URL") ||
    readEnvValue(env, "SUPABASE_URL") ||
    String(import.meta.env["VITE_SUPABASE_URL"] || "")
  )
    .trim()
    .replace(/\/$/, "");
  const key =
    readEnvValue(env, "VITE_SUPABASE_ANON_KEY") ||
    readEnvValue(env, "SUPABASE_ANON_KEY") ||
    String(import.meta.env["VITE_SUPABASE_ANON_KEY"] || "").trim();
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

/** Answer the storefront catalog on the worker when Express is not deployed. */
export async function publicCatalogResponse(request: Request, env: unknown): Promise<Response | null> {
  if (request.method !== "GET") return null;
  const pathname = new URL(request.url).pathname;
  if (pathname !== "/api/products" && pathname !== "/api/reviews") return null;

  const config = publicSupabaseFromEnv(env);
  if (!config) return null;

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
