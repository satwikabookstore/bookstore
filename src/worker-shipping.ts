import { trackShipment } from "./lib/shipmozo";
import { runtimeEnv } from "./worker-env";

type Row = Record<string, unknown>;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

function service(env: Record<string, string>) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
}

function statusFor(raw: unknown) {
  const status = String(raw || "").toLowerCase();
  if (status.includes("delivered")) return "delivered";
  if (status.includes("rto") || status.includes("return")) return "rto";
  if (status.includes("picked") || status.includes("transit") || status.includes("out for delivery")) return "shipped";
  return "waiting_to_be_picked";
}

/** Cron-compatible polling endpoint because the supplied Shipmozo guide does not document webhooks. */
export async function shippingSyncResponse(request: Request, env: unknown): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/shipping/sync" || request.method !== "GET") return null;
  const settings = runtimeEnv();
  const expected = settings.SHIPMOZO_SYNC_SECRET || "";
  const provided = request.headers.get("x-shipping-sync-secret") || url.searchParams.get("secret") || "";
  if (!expected || provided !== expected) return json({ ok: false, error: "Unauthorized" }, 401);
  const credentials = service(settings);
  if (!credentials) return json({ ok: false, error: "Supabase is not configured" }, 503);
  const query = "orders?select=id,awb,order_status&awb=not.is.null&order_status=in.(waiting_to_be_picked,shipped,in_transit,out_for_delivery)";
  const response = await fetch(`${credentials.url}/rest/v1/${query}`, { headers: { apikey: credentials.key, Authorization: `Bearer ${credentials.key}` } });
  if (!response.ok) return json({ ok: false, error: "Could not load open shipments" }, 502);
  const orders = (await response.json()) as Row[];
  let updated = 0;
  for (const order of orders) {
    try {
      const tracking = await trackShipment(settings, String(order.awb));
      const next = statusFor(tracking.current_status);
      if (next === order.order_status) continue;
      await fetch(`${credentials.url}/rest/v1/orders?id=eq.${encodeURIComponent(String(order.id))}`, {
        method: "PATCH",
        headers: { apikey: credentials.key, Authorization: `Bearer ${credentials.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ order_status: next }),
      });
      updated += 1;
    } catch (error) {
      console.error("[shipping/sync] failed", order.id, error instanceof Error ? error.message : error);
    }
  }
  return json({ ok: true, checked: orders.length, updated });
}
