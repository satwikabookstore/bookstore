import { randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";

function missingSchema(error) { return /admin_notifications|admin_activity_logs|integration_logs|schema cache|does not exist|PGRST205/i.test(error?.message || ""); }
function unavailable(error) { return Object.assign(new Error(missingSchema(error) ? "Admin operations migration is required. Apply supabase/migrations/016_admin_operations.sql." : error?.message || "Admin operations unavailable"), { status: missingSchema(error) ? 503 : 500, migration_required: missingSchema(error) }); }
function cap(value, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(1, Math.min(max, Math.floor(n))) : fallback; }

export function integrationConfiguration() {
  return {
    supabase: { configured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY), verified: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) },
    razorpay: { configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET), verified: false },
    shipmozo: { configured: Boolean(process.env.SHIPMOZO_API_KEY && process.env.SHIPMOZO_BASE_URL), verified: false },
    email: { configured: Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST), verified: false },
  };
}

async function table(name) {
  if (!hasSupabase()) return null;
  return getServiceClient().from(name);
}

export async function listNotifications({ unread = "", limit = "30" } = {}) {
  const q = await table("admin_notifications");
  if (!q) return { notifications: [], migration_required: false };
  let query = q.select("*").order("created_at", { ascending: false }).limit(cap(limit, 100, 30));
  if (String(unread) === "true") query = query.is("read_at", null);
  const { data, error } = await query;
  if (error) throw unavailable(error);
  return { notifications: data || [], unread_count: (data || []).filter((row) => !row.read_at).length };
}

export async function markNotificationRead(id, all = false) {
  const q = await table("admin_notifications");
  if (!q) return { updated: 0 };
  const update = { read_at: new Date().toISOString() };
  const query = all ? q.update(update).is("read_at", null) : q.update(update).eq("id", id);
  const { data, error } = await query.select("id");
  if (error) throw unavailable(error);
  return { updated: data?.length || 0 };
}

export async function listActivityLogs({ q = "", action = "", entity_type = "", limit = "50" } = {}) {
  const client = await table("admin_activity_logs");
  if (!client) return { logs: [] };
  let query = client.select("*").order("created_at", { ascending: false }).limit(cap(limit, 100, 50));
  if (action) query = query.eq("action", String(action).slice(0, 80));
  if (entity_type) query = query.eq("entity_type", String(entity_type).slice(0, 80));
  if (q) query = query.or(`action.ilike.%${String(q).replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 40)}%,entity_id.ilike.%${String(q).replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 40)}%`);
  const { data, error } = await query;
  if (error) throw unavailable(error);
  return { logs: data || [] };
}

export async function listIntegrationLogs({ integration = "", limit = "50" } = {}) {
  const client = await table("integration_logs");
  if (!client) return { logs: [] };
  let query = client.select("*").order("created_at", { ascending: false }).limit(cap(limit, 100, 50));
  if (integration) query = query.eq("integration", String(integration).slice(0, 30));
  const { data, error } = await query;
  if (error) throw unavailable(error);
  return { logs: data || [] };
}

export async function recordActivity({ admin_user_id = null, action, entity_type = null, entity_id = null, previous_value = null, updated_value = null, reason = null, correlation_ref = randomUUID() }) {
  const client = await table("admin_activity_logs");
  if (!client || !action) return null;
  const { data, error } = await client.insert({ admin_user_id, action: String(action).slice(0, 100), entity_type, entity_id: entity_id == null ? null : String(entity_id), previous_value, updated_value, reason, correlation_ref }).select("id").single();
  if (error) { console.error("[admin/activity]", error.message); return null; }
  return data;
}

export async function recordIntegrationLog(input) {
  const client = await table("integration_logs");
  if (!client) return null;
  const safeError = String(input.sanitized_error || "").replace(/(authorization|token|secret|api[_ -]?key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]").slice(0, 500) || null;
  const { data, error } = await client.insert({ ...input, sanitized_error: safeError }).select("id").single();
  if (error) { console.error("[integration/log]", error.message); return null; }
  return data;
}

export async function integrationStatus() {
  const logs = await listIntegrationLogs({ limit: "20" }).catch(() => ({ logs: [] }));
  return { integrations: integrationConfiguration(), recent_logs: logs.logs };
}
