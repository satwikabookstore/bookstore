import { getAuthClient, getServiceClient, hasSupabase } from "./supabase.js";

/**
 * Verify Supabase JWT and ensure user is in admins table.
 * Dev fallback: if SUPABASE not configured AND ADMIN_DEV_TOKEN matches, allow.
 */
export async function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

    if (!token) {
      return res.status(401).json({ ok: false, error: "Missing Authorization bearer token" });
    }

    // Local-only bypass when Supabase is not wired yet
    if (!hasSupabase()) {
      if (token === process.env.ADMIN_DEV_TOKEN && process.env.ADMIN_DEV_TOKEN) {
        req.admin = { id: "dev-admin", email: "admin@localhost" };
        return next();
      }
      return res.status(503).json({
        ok: false,
        error: "Supabase not configured. Set SUPABASE_URL + keys, or ADMIN_DEV_TOKEN for local admin.",
      });
    }

    const auth = getAuthClient();
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ ok: false, error: "Invalid or expired session" });
    }

    const sb = getServiceClient();
    const { data: adminRow, error: adminErr } = await sb
      .from("admins")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (adminErr) {
      return res.status(500).json({ ok: false, error: adminErr.message });
    }
    if (!adminRow) {
      return res.status(403).json({ ok: false, error: "Not an admin" });
    }

    req.admin = { id: data.user.id, email: data.user.email };
    req.accessToken = token;
    return next();
  } catch (err) {
    console.error("[requireAdmin]", err);
    return res.status(500).json({ ok: false, error: "Auth check failed" });
  }
}
