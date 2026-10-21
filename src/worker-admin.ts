import { publicSupabaseFromEnv } from "./worker-catalog";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function bearer(request: Request) {
  const header = request.headers.get("authorization") || "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

/** Confirm the browser session belongs to a row in public.admins. Uses the anon key and the user's token. */
export async function publicAdminResponse(request: Request, env: unknown): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/admin/me" || request.method !== "GET") return null;

  const token = bearer(request);
  if (!token) return json({ ok: false, error: "Missing Authorization bearer token" }, 401);

  const config = publicSupabaseFromEnv(env);
  if (!config) return json({ ok: false, error: "Supabase is not configured" }, 503);

  const userResponse = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.key, Authorization: `Bearer ${token}` },
  });
  if (!userResponse.ok) return json({ ok: false, error: "Invalid or expired session" }, 401);
  const user = (await userResponse.json()) as { id?: string; email?: string };
  if (!user.id) return json({ ok: false, error: "Invalid or expired session" }, 401);

  const adminResponse = await fetch(
    `${config.url}/rest/v1/admins?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`,
    {
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    },
  );
  if (!adminResponse.ok) return json({ ok: false, error: "Could not check admin access" }, 502);
  const rows = (await adminResponse.json()) as unknown[];
  if (!Array.isArray(rows) || rows.length === 0) {
    return json({ ok: false, error: "Not an admin" }, 403);
  }

  return json({ ok: true, admin: { id: user.id, email: user.email || null } });
}
