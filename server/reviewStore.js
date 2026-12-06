import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";
import { getProductById, getProductBySlug } from "./productStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PATH = path.join(__dirname, "data", "reviews.json");
const SEED_PATH = path.join(__dirname, "data", "reviews.seed.json");

function ensureLocal() {
  const dir = path.dirname(LOCAL_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(LOCAL_PATH)) {
    fs.copyFileSync(SEED_PATH, LOCAL_PATH);
  }
}

function readLocal() {
  ensureLocal();
  try {
    return JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8"));
  } catch {
    return [];
  }
}

function writeLocal(rows) {
  ensureLocal();
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(rows, null, 2), "utf8");
}

async function attachProduct(row) {
  let product = null;
  if (row.product_id) product = await getProductById(row.product_id);
  if (!product && row.product_slug) product = await getProductBySlug(row.product_slug);
  return {
    ...row,
    product_id: product?.id ?? row.product_id ?? null,
    product_slug: product?.slug ?? row.product_slug ?? null,
    product_name: product?.name ?? row.product_name ?? null,
  };
}

export function reviewStats(rows) {
  if (!rows.length) return { count: 0, average: 0 };
  const sum = rows.reduce((s, r) => s + Number(r.rating || 0), 0);
  return {
    count: rows.length,
    average: Math.round((sum / rows.length) * 10) / 10,
  };
}

/** Public: published + permission only */
export async function listPublishedReviews() {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("reviews")
      .select("*, products(id, slug, name)")
      .eq("published", true)
      .eq("permission", true)
      .order("review_date", { ascending: false });
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return (data || []).map((r) => ({
      ...r,
      product_slug: r.products?.slug ?? null,
      product_name: r.products?.name ?? null,
      products: undefined,
    }));
  }
  const rows = readLocal().filter((r) => r.published && r.permission);
  return Promise.all(rows.map(attachProduct));
}

export async function listAllReviews() {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb
      .from("reviews")
      .select("*, products(id, slug, name)")
      .order("created_at", { ascending: false });
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return (data || []).map((r) => ({
      ...r,
      product_slug: r.products?.slug ?? null,
      product_name: r.products?.name ?? null,
      products: undefined,
    }));
  }
  return Promise.all(readLocal().map(attachProduct));
}

function validateReview(input, { requirePermissionForPublish = true } = {}) {
  const customer_name = String(input.customer_name || "").trim();
  const city = String(input.city || "").trim();
  const body = String(input.body || "").trim();
  const image_url = String(input.image_url || "").trim();
  const rating = Math.round(Number(input.rating));
  const source = String(input.source || "website");
  const verified = Boolean(input.verified);
  const permission = Boolean(input.permission);
  const published = Boolean(input.published);
  const product_id = input.product_id || null;
  const review_date = input.review_date || new Date().toISOString().slice(0, 10);

  if (!customer_name) throw Object.assign(new Error("customer_name is required"), { status: 400 });
  if (!body) throw Object.assign(new Error("body is required"), { status: 400 });
  if (rating < 1 || rating > 5) throw Object.assign(new Error("rating must be 1–5"), { status: 400 });
  if (!["website", "whatsapp", "instagram"].includes(source)) {
    throw Object.assign(new Error("invalid source"), { status: 400 });
  }
  if (requirePermissionForPublish && published && !permission) {
    throw Object.assign(new Error("Customer permission is required before publishing"), { status: 400 });
  }

  return {
    customer_name,
    city,
    rating,
    body,
    image_url,
    product_id,
    source,
    verified,
    permission,
    published,
    review_date,
  };
}

export async function createReview(input) {
  const row = validateReview(input);
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("reviews").insert(row).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return attachProduct(data);
  }
  const local = readLocal();
  const created = {
    id: randomUUID(),
    ...row,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  local.unshift(created);
  writeLocal(local);
  return attachProduct(created);
}

export async function updateReview(id, patch, adminUserId = null) {
  const existing = (await listAllReviews()).find((r) => r.id === id);
  if (!existing) throw Object.assign(new Error("Review not found"), { status: 404 });
  const merged = validateReview({ ...existing, ...patch });

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("reviews").update(merged).eq("id", id).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    if (Object.prototype.hasOwnProperty.call(patch, "published")) {
      await sb.from("review_moderation_history").insert({ review_id: id, from_published: existing.published, to_published: Boolean(merged.published), reason: String(patch.moderation_reason || ""), admin_user_id: adminUserId || null });
    }
    return attachProduct(data);
  }

  const local = readLocal();
  const idx = local.findIndex((r) => r.id === id);
  if (idx === -1) throw Object.assign(new Error("Review not found"), { status: 404 });
  local[idx] = { ...local[idx], ...merged, updated_at: new Date().toISOString() };
  writeLocal(local);
  return attachProduct(local[idx]);
}

export async function deleteReview(id) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { error } = await sb.from("reviews").delete().eq("id", id);
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return { deleted: true };
  }
  writeLocal(readLocal().filter((r) => r.id !== id));
  return { deleted: true };
}
