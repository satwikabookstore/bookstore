import { createFileRoute } from "@tanstack/react-router";
import { gateAdmin } from "@/worker-admin";
import { runtimeEnv } from "@/worker-env";

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function errorMessage(data: unknown) {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Could not load reviews";
}

function shapeReview(row: Record<string, unknown>) {
  const product = row.products;
  const joined = Array.isArray(product) ? product[0] : product;
  const info = joined && typeof joined === "object" ? (joined as Record<string, unknown>) : null;
  return {
    ...row,
    product_slug: info && typeof info.slug === "string" ? info.slug : null,
    product_name: info && typeof info.name === "string" ? info.name : null,
    products: undefined,
  };
}

async function serviceGet(path: string) {
  const env = runtimeEnv();
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return { ok: false as const, status: 503, data: { message: "SUPABASE_SERVICE_ROLE_KEY is not set" } };
  const response = await fetch(`${url}/rest/v1/${path}`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
    },
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

export const Route = createFileRoute("/api/admin/reviews")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await gateAdmin(request);
        if (denied) return denied;

        let result = await serviceGet("reviews?select=*,products(id,slug,name)&order=created_at.desc");
        if (!result.ok) result = await serviceGet("reviews?select=*&order=review_date.desc");
        if (!result.ok) return json({ ok: false, error: errorMessage(result.data) }, result.status === 503 ? 503 : 502);

        const reviews = (Array.isArray(result.data) ? result.data : []).map((row) =>
          shapeReview(row as Record<string, unknown>),
        );
        return json({ ok: true, reviews });
      },
    },
  },
});
