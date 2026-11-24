import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PATH = path.join(__dirname, "data", "categories.json");
const PRODUCTS_PATH = path.join(__dirname, "data", "products.json");

export const DEFAULT_CATEGORIES = [
  { id: "20000000-0000-4000-8000-000000000001", slug: "current-affairs", name: "Current Affairs", description: "Daily updates, annual reviews and competitive-exam current affairs.", active: true, sort_order: 1 },
  { id: "20000000-0000-4000-8000-000000000002", slug: "history", name: "History", description: "Indian, world and Maharashtra history for readers and aspirants.", active: true, sort_order: 2 },
  { id: "20000000-0000-4000-8000-000000000003", slug: "polity", name: "Polity", description: "Constitution, governance and public administration.", active: true, sort_order: 3 },
  { id: "20000000-0000-4000-8000-000000000004", slug: "economics", name: "Economics", description: "Indian economy, finance and development.", active: true, sort_order: 4 },
  { id: "20000000-0000-4000-8000-000000000005", slug: "geography", name: "Geography", description: "Physical, human and Indian geography with maps.", active: true, sort_order: 5 },
  { id: "20000000-0000-4000-8000-000000000006", slug: "competitive-exams", name: "Competitive Exams", description: "Practice, strategy and reference books for major exams.", active: true, sort_order: 6 },
];

function ensureLocal() {
  const directory = path.dirname(LOCAL_PATH);
  if (!fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
  if (!fs.existsSync(LOCAL_PATH)) {
    fs.writeFileSync(LOCAL_PATH, JSON.stringify(DEFAULT_CATEGORIES, null, 2), "utf8");
  }
}

function readLocal() {
  ensureLocal();
  try {
    const rows = JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8"));
    return Array.isArray(rows) ? rows : DEFAULT_CATEGORIES;
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

function writeLocal(rows) {
  ensureLocal();
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(rows, null, 2), "utf8");
}

function slugify(value) {
  const slug = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return slug || `category-${Date.now()}`;
}

function normalizeCategory(row) {
  return {
    id: String(row.id || row.slug),
    slug: String(row.slug || ""),
    name: String(row.name || "Category"),
    description: String(row.description || ""),
    active: row.active !== false,
    sort_order: Math.max(0, Math.round(Number(row.sort_order) || 0)),
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function isMissingTable(error) {
  return /categories|schema cache|does not exist|PGRST205/i.test(String(error?.message || ""));
}

export async function listCategories({ includeInactive = false } = {}) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    let query = sb.from("categories").select("*").order("sort_order", { ascending: true }).order("name", { ascending: true });
    if (!includeInactive) query = query.eq("active", true);
    const { data, error } = await query;
    if (error) {
      if (!includeInactive && isMissingTable(error)) return DEFAULT_CATEGORIES.map(normalizeCategory);
      const wrapped = new Error(isMissingTable(error) ? "Categories table is missing. Run supabase/migrations/007_bookstore_catalog.sql." : error.message);
      wrapped.status = isMissingTable(error) ? 503 : 500;
      throw wrapped;
    }
    return (data || []).map(normalizeCategory);
  }
  const rows = readLocal().map(normalizeCategory).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  return includeInactive ? rows : rows.filter((row) => row.active);
}

export async function createCategory(input) {
  const row = {
    slug: slugify(input.slug || input.name),
    name: String(input.name || "").trim(),
    description: String(input.description || "").trim(),
    active: input.active !== false,
    sort_order: Math.max(0, Math.round(Number(input.sort_order) || 0)),
  };
  if (!row.name) throw Object.assign(new Error("name is required"), { status: 400 });

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("categories").insert(row).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return normalizeCategory(data);
  }

  const rows = readLocal();
  if (rows.some((category) => category.slug === row.slug)) {
    throw Object.assign(new Error("A category with this name already exists"), { status: 400 });
  }
  const created = { ...row, id: randomUUID(), created_at: new Date().toISOString() };
  rows.push(created);
  writeLocal(rows);
  return normalizeCategory(created);
}

export async function updateCategory(id, patch) {
  const allowed = ["name", "description", "active", "sort_order", "slug"];
  const updates = {};
  for (const key of allowed) {
    if (patch[key] !== undefined) updates[key] = patch[key];
  }
  if (updates.name !== undefined) updates.name = String(updates.name).trim();
  if (updates.description !== undefined) updates.description = String(updates.description).trim();
  if (updates.slug !== undefined) updates.slug = slugify(updates.slug);
  if (updates.sort_order !== undefined) updates.sort_order = Math.max(0, Math.round(Number(updates.sort_order) || 0));

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("categories").update(updates).eq("id", id).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return normalizeCategory(data);
  }

  const rows = readLocal();
  const index = rows.findIndex((category) => category.id === id);
  if (index === -1) throw Object.assign(new Error("Category not found"), { status: 404 });
  rows[index] = { ...rows[index], ...updates, updated_at: new Date().toISOString() };
  writeLocal(rows);
  return normalizeCategory(rows[index]);
}

export async function deleteCategory(id) {
  const categories = await listCategories({ includeInactive: true });
  const category = categories.find((item) => item.id === id);
  if (!category) throw Object.assign(new Error("Category not found"), { status: 404 });

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { count, error: countError } = await sb.from("products").select("id", { count: "exact", head: true }).eq("category", category.slug);
    if (countError) throw Object.assign(new Error(countError.message), { status: 500 });
    if ((count || 0) > 0) {
      const updated = await updateCategory(id, { active: false });
      return { deleted: false, soft: true, category: updated };
    }
    const { error } = await sb.from("categories").delete().eq("id", id);
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return { deleted: true, soft: false };
  }

  let used = false;
  if (fs.existsSync(PRODUCTS_PATH)) {
    try {
      const products = JSON.parse(fs.readFileSync(PRODUCTS_PATH, "utf8"));
      used = products.some((product) => product.category === category.slug);
    } catch {
      used = false;
    }
  }
  if (used) {
    const updated = await updateCategory(id, { active: false });
    return { deleted: false, soft: true, category: updated };
  }
  const rows = readLocal().filter((item) => item.id !== id);
  writeLocal(rows);
  return { deleted: true, soft: false };
}
