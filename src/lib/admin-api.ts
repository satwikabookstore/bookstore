import { apiUrl } from "./api";
import { getAdminAccessToken } from "./supabase-client";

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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function fetchAdminMe() {
  return adminFetch("/api/admin/me");
}

export function fetchAdminStats() {
  return adminFetch("/api/admin/stats");
}

export function fetchAdminProducts() {
  return adminFetch("/api/admin/products");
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

export function shipAdminOrder(id: string) {
  return adminFetch(`/api/admin/orders/${id}/ship`, { method: "POST", body: "{}" });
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
