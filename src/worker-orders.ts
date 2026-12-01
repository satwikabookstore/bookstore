/**
 * Customer order tracking for the Vercel deployment (mirrors the Express routes
 * POST /api/orders/by-phone and POST /api/orders/track).
 *
 * Customers have no account: they identify themselves with the phone number used
 * at checkout. Only non-sensitive summary fields are returned (no name, address or email).
 */
import { runtimeEnv } from "./worker-env";
import { trackShipment } from "./lib/shipmozo";

type Row = Record<string, unknown>;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function credentials() {
  const env = runtimeEnv();
  const url = (env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"] || "").replace(/\/$/, "");
  const key = env["SUPABASE_SERVICE_ROLE_KEY"] || "";
  return url && key ? { url, key } : null;
}

const hits = new Map<string, number[]>();
/** Best-effort per-instance limiter; the real protection is that responses hold no personal data. */
function allow(ip: string, limit = 10, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) return false;
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

const last10 = (value: unknown) => String(value ?? "").replace(/\D/g, "").slice(-10);

function publicOrderNumber(order: Row) {
  const address = (order["address"] && typeof order["address"] === "object" ? order["address"] : {}) as Row;
  const stored = order["order_number"] || address["order_number"];
  if (stored) return String(stored).toUpperCase();
  return `SN-${String(order["id"]).replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

async function ordersForPhone(phone: string): Promise<Row[]> {
  const creds = credentials();
  if (!creds) throw new Error("Orders are not configured");
  const wanted = last10(phone);
  const res = await fetch(
    `${creds.url}/rest/v1/orders?select=*,order_items(*)&phone=ilike.*${wanted.slice(-4)}&order=created_at.desc&limit=200`,
    { headers: { apikey: creds.key, Authorization: `Bearer ${creds.key}` } },
  );
  if (!res.ok) throw new Error(`Orders lookup failed (${res.status})`);
  const rows = (await res.json()) as Row[];
  return rows.filter((o) => last10(o["phone"]) === wanted);
}

const isPaid = (o: Row) => !["pending", "failed"].includes(String(o["payment_status"] || ""));

async function readJson(request: Request): Promise<Row> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" ? (body as Row) : {};
  } catch {
    return {};
  }
}

export async function publicOrdersResponse(request: Request): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (request.method !== "POST") return null;
  if (pathname !== "/api/orders/by-phone" && pathname !== "/api/orders/track") return null;

  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!allow(`${pathname}:${ip}`)) {
      return json({ ok: false, error: "Too many attempts. Please try again in a minute." }, 429);
    }
    const body = await readJson(request);

    if (pathname === "/api/orders/by-phone") {
      if (last10(body["phone"]).length < 10) {
        return json({ ok: false, error: "Enter a valid 10-digit phone number" }, 400);
      }
      const orders = (await ordersForPhone(String(body["phone"])))
        .filter(isPaid)
        .slice(0, 25)
        .map((o) => ({
          orderNumber: publicOrderNumber(o),
          created_at: o["created_at"] ?? null,
          total_paise: o["total_paise"] ?? null,
          order_status: o["order_status"] || "new",
          items: ((o["order_items"] as Row[] | undefined) || [])
            .map((i) => String(i["name_snapshot"] || ""))
            .filter(Boolean)
            .slice(0, 3),
          shipped: Boolean(o["courier"] || o["tracking_number"] || o["awb"] || o["tracking_url"]),
        }));
      return json({ ok: true, orders });
    }

    // /api/orders/track
    const number = String(body["orderNumber"] || "").trim().toUpperCase();
    if (!number || last10(body["phone"]).length < 10) return json({ ok: true, found: false });
    const order = (await ordersForPhone(String(body["phone"]))).find(
      (o) => isPaid(o) && publicOrderNumber(o) === number,
    );
    if (!order) return json({ ok: true, found: false });
    let live: Row = {};
    if (order["awb"] || order["tracking_number"]) {
      try {
        live = await trackShipment(runtimeEnv(), String(order["awb"] || order["tracking_number"]));
      } catch (error) {
        console.warn("[orders/track] Shipmozo sync unavailable", error instanceof Error ? error.message : error);
      }
    }
    const liveStatus = String(live["current_status"] || "").toLowerCase();
    const liveOrderStatus = liveStatus.includes("delivered")
      ? "delivered"
      : liveStatus.includes("rto") || liveStatus.includes("return")
        ? "rto"
        : liveStatus.includes("picked") || liveStatus.includes("transit") || liveStatus.includes("out for delivery")
          ? "shipped"
          : String(order["order_status"] || "new");
    return json({
      ok: true,
      found: true,
      order: {
        orderNumber: publicOrderNumber(order),
        order_status: liveOrderStatus,
        payment_status: order["payment_status"],
        tracking_number: live["awb_number"] || order["tracking_number"] || order["awb"] || null,
        awb: live["awb_number"] || order["awb"] || null,
        courier: live["courier"] || order["courier"] || null,
        tracking_url: order["tracking_url"] || null,
        created_at: order["created_at"] || null,
        live_tracking: live,
      },
    });
  } catch (error) {
    console.error("[worker-orders]", error instanceof Error ? error.message : error);
    return json({ ok: false, error: "Could not look up orders" }, 500);
  }
}
