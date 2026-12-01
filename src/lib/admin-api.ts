import { apiUrl } from "./api";
import { getAdminAccessToken, getAdminSession, getSupabaseBrowser } from "./supabase-client";

async function adminFetch(path: string, init: RequestInit = {}) {
  const token = await getAdminAccessToken();
  if (!token) throw new Error("Not authenticated");
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { data = { error: text }; }
  if (!res.ok) throw new Error(String(data.error || data.message || `Request failed (${res.status})`));
  return data;
}

export async function fetchAdminMe() {
  const sb = getSupabaseBrowser();
  const session = await getAdminSession();
  if (sb && session?.user?.id && session.user.id !== "dev-admin") {
    const { data, error } = await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Not an admin");
    return { ok: true as const, admin: { id: session.user.id, email: session.user.email ?? null } };
  }
  return adminFetch("/api/admin/me");
}

export function fetchAdminStats() {
  return adminFetch("/api/admin/stats");
}

export function fetchAdminProducts() {
  return adminFetch("/api/admin/products");
}

export function fetchAdminCategories() {
  return adminFetch("/api/admin/categories");
}

export function createAdminCategory(body: Record<string, unknown>) {
  return adminFetch("/api/admin/categories", { method: "POST", body: JSON.stringify(body) });
}

export function updateAdminCategory(id: string, body: Record<string, unknown>) {
  return adminFetch(`/api/admin/categories/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteAdminCategory(id: string) {
  return adminFetch(`/api/admin/categories/${id}`, { method: "DELETE" });
}

export function createAdminProduct(body: Record<string, unknown>) {
  return adminFetch("/api/admin/products", { method: "POST", body: JSON.stringify(body) });
}

export function updateAdminProduct(id: string, body: Record<string, unknown>) {
  return adminFetch(`/api/admin/products/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteAdminProduct(id: string) {
  return adminFetch(`/api/admin/products/${id}`, { method: "DELETE" });
}

export async function uploadProductImage(file: File) {
  const token = await getAdminAccessToken();
  if (!token) throw new Error("Not authenticated");
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(apiUrl("/api/admin/products/upload"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Upload failed");
  return data as { ok: true; url: string };
}

export function fetchAdminOrders(params: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) q.set(k, v);
  }
  const qs = q.toString();
  return adminFetch(`/api/admin/orders${qs ? `?${qs}` : ""}`);
}

export function fetchAdminOrder(id: string) {
  return adminFetch(`/api/admin/orders/${id}`);
}

export function updateAdminOrder(id: string, body: Record<string, unknown>) {
  return adminFetch(`/api/admin/orders/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function acceptAdminOrder(id: string) {
  return adminFetch(`/api/admin/orders/${id}/accept`, { method: "POST", body: "{}" });
}

export function cancelAdminOrder(id: string) {
  return adminFetch(`/api/admin/orders/${id}/cancel`, { method: "POST", body: "{}" });
}

export function packAdminOrder(id: string, pickupDate?: string) {
  return adminFetch(`/api/admin/orders/${id}/pack`, { method: "POST", body: JSON.stringify({ pickup_date: pickupDate }) });
}

export function scheduleAdminPickup(id: string, pickupDate: string) {
  return adminFetch(`/api/admin/orders/${id}/schedule`, { method: "POST", body: JSON.stringify({ pickup_date: pickupDate }) });
}

export function syncAdminCourierStatus(id: string) {
  return adminFetch(`/api/admin/orders/${id}/track`, { method: "POST", body: "{}" });
}

export async function fetchAdminLabel(id: string) {
  const data = await adminFetch(`/api/admin/orders/${id}/label`);
  return data as { ok: true; label?: { label?: string } };
}

export function remitCodOrder(id: string) {
  return adminFetch(`/api/admin/orders/${id}/cod-remit`, { method: "POST", body: "{}" });
}

export function refundCodAdvance(id: string) {
  return adminFetch(`/api/admin/orders/${id}/refund-advance`, { method: "POST", body: "{}" });
}

export function fetchAdminSettings() {
  return adminFetch("/api/admin/settings");
}

export function saveAdminSettings(body: Record<string, unknown>) {
  return adminFetch("/api/admin/settings", { method: "PUT", body: JSON.stringify(body) });
}

export async function downloadOrdersCsv(params: Record<string, string | undefined> = {}) {
  const token = await getAdminAccessToken();
  if (!token) throw new Error("Not authenticated");
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) q.set(k, v);
  }
  const qs = q.toString();
  const res = await fetch(apiUrl(`/api/admin/orders/export.csv${qs ? `?${qs}` : ""}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("CSV export failed");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "orders.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function fetchAdminCoupons() {
  return adminFetch("/api/admin/coupons");
}

export function createAdminCoupon(body: Record<string, unknown>) {
  return adminFetch("/api/admin/coupons", { method: "POST", body: JSON.stringify(body) });
}

export function fetchAdminReviews() {
  return adminFetch("/api/admin/reviews");
}

export function createAdminReview(body: Record<string, unknown>) {
  return adminFetch("/api/admin/reviews", { method: "POST", body: JSON.stringify(body) });
}

export function updateAdminReview(id: string, body: Record<string, unknown>) {
  return adminFetch(`/api/admin/reviews/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function deleteAdminReview(id: string) {
  return adminFetch(`/api/admin/reviews/${id}`, { method: "DELETE" });
}

export async function uploadReviewImage(file: File) {
  const token = await getAdminAccessToken();
  if (!token) throw new Error("Not authenticated");
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(apiUrl("/api/admin/reviews/upload"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Upload failed");
  return data as { ok: true; url: string };
}
