import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";
import { BOOK_SEED } from "./bookSeed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PATH = path.join(__dirname, "data", "products.json");
const LEGACY_SLUGS = new Set([
  "snakelace",
  "serpentine-pendant",
  "herringbone-silver",
  "twin-coil-layered",
  "cobra-choker",
  "ouroboros-medallion",
  "serpent-lariat",
]);

function ensureLocal() {
  const dir = path.dirname(LOCAL_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(LOCAL_PATH)) {
    fs.writeFileSync(LOCAL_PATH, JSON.stringify(BOOK_SEED, null, 2), "utf8");
    return;
  }
  try {
    const rows = JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8"));
    if (Array.isArray(rows) && rows.length > 0 && rows.every((row) => LEGACY_SLUGS.has(row.slug))) {
      fs.writeFileSync(LOCAL_PATH, JSON.stringify(BOOK_SEED, null, 2), "utf8");
    }
  } catch {
    fs.writeFileSync(LOCAL_PATH, JSON.stringify(BOOK_SEED, null, 2), "utf8");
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

function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

const INR_PER_USD = 83.5;

export function normalizeProduct(row) {
  if (!row) return null;
  const finishes = Array.isArray(row.finishes) ? row.finishes : [];
  const styles = Array.isArray(row.styles) ? row.styles : [];
  const lengths = Array.isArray(row.lengths) ? row.lengths : [];

  const storedPaise = Number(row.price_paise);
  const hasStoredPaise = Number.isFinite(storedPaise) && storedPaise >= 0 && row.price_paise != null;
  const pricePaise = hasStoredPaise ? Math.round(storedPaise) : 0;
  const storedMrp = Number(row.mrp_paise);
  const mrpPaise = Number.isFinite(storedMrp) && storedMrp >= pricePaise ? Math.round(storedMrp) : pricePaise;
  const priceUsd = pricePaise / 100 / INR_PER_USD;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    tagline: row.tagline ?? "",
    price_paise: pricePaise,
    mrp_paise: mrpPaise,
    price_usd: priceUsd,
    priceUsd,
    amountUsd: priceUsd.toFixed(2),
    stock: Number(row.stock) || 0,
    category: row.category || "current-affairs",
    author: row.author || "",
    publisher: row.publisher || "",
    isbn: row.isbn || "",
    sku: row.sku || "",
    purchase_cost_paise: row.purchase_cost_paise == null ? null : Number(row.purchase_cost_paise),
    low_stock_threshold: Math.max(0, Number(row.low_stock_threshold) || 5),
    reserved_stock: Math.max(0, Number(row.reserved_stock) || 0),
    damaged_stock: Math.max(0, Number(row.damaged_stock) || 0),
    language: row.language || "English",
    pages: Math.max(0, Number(row.pages) || 0),
    edition: row.edition || "",
    format: row.format || "Paperback",
    featured: row.featured === true,
    image_url: row.image_url || null,
    images: row.image_url ? [row.image_url] : [],
    finishes,
    styles,
    lengths,
    weight_grams: Math.max(1, Number(row.weight_grams) || 200),
    length: Number(row.length) || 10,
    breadth: Number(row.breadth) || 10,
    height: Number(row.height) || 5,
    active: row.active !== false,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
    rating: 5,
    reviews: [],
    benefits: [],
    highlight: row.featured === true,
  };
}

export async function listProducts({ includeInactive = false } = {}) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    let q = sb.from("products").select("*").order("created_at", { ascending: false });
    if (!includeInactive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return (data || []).map(normalizeProduct);
  }
  let rows = readLocal();
  if (!includeInactive) rows = rows.filter((r) => r.active !== false);
  return rows.map(normalizeProduct);
}

export async function getProductBySlug(slug) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("products").select("*").eq("slug", slug).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return normalizeProduct(data);
  }
  return normalizeProduct(readLocal().find((r) => r.slug === slug) ?? null);
}

export async function getProductById(id) {
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("products").select("*").eq("id", id).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return normalizeProduct(data);
  }
  return normalizeProduct(readLocal().find((r) => r.id === id) ?? null);
}

/** Resolve cart lines against DB prices. Never trusts client amounts. */
export async function computeCartFromDb(body) {
  const lines =
    Array.isArray(body.cart) && body.cart.length > 0
      ? body.cart
      : body.productId
        ? [{ productId: body.productId, qty: 1 }]
        : [];

  if (lines.length === 0) {
    throw Object.assign(new Error("cart or productId is required"), { status: 400 });
  }

  const flat = Number(process.env.RAZORPAY_TEST_FLAT_PAISE);
  const useFlat = Number.isFinite(flat) && flat > 0;

  let amountInrPaise = 0;
  let weightGrams = 0;
  let maxL = 10;
  let maxB = 10;
  let sumH = 0;
  const items = [];

  for (const line of lines) {
    const key = String(line.productId || line.slug || "").trim();
    if (!key) continue;
    let product = await getProductBySlug(key);
    if (!product) product = await getProductById(key);
    if (!product || !product.active) {
      throw Object.assign(new Error(`Unknown or inactive product: ${key}`), { status: 400 });
    }
    const qty = Math.min(10, Math.max(1, Number(line.qty) || 1));
    if (product.stock < qty) {
      throw Object.assign(new Error(`Insufficient stock for ${product.name}`), { status: 400 });
    }
    amountInrPaise += product.price_paise * qty;
    weightGrams += product.weight_grams * qty;
    maxL = Math.max(maxL, product.length);
    maxB = Math.max(maxB, product.breadth);
    sumH += product.height * qty;
    items.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      qty,
      price_paise: product.price_paise,
      purchase_cost_paise: product.purchase_cost_paise,
      weight_grams: product.weight_grams,
    });
  }

  if (items.length === 0) {
    throw Object.assign(new Error("cart or productId is required"), { status: 400 });
  }

  if (useFlat) amountInrPaise = Math.round(flat);

  return {
    items,
    amountInrPaise,
    amountUsd: (amountInrPaise / 100 / 83.5).toFixed(2),
    testFlatPaise: useFlat ? Math.round(flat) : null,
    weightGrams: Math.max(50, weightGrams || 200),
    dims: { length: maxL, breadth: maxB, height: Math.max(5, sumH || 5) },
  };
}

export async function createProduct(input) {
  const slug = input.slug?.trim() || slugify(input.name);
  const row = {
    slug,
    name: String(input.name || "").trim(),
    description: String(input.description || "").trim(),
    tagline: String(input.tagline || "").trim(),
    price_paise: Math.max(0, Math.round(Number(input.price_paise) || 0)),
    mrp_paise: Math.max(0, Math.round(Number(input.mrp_paise ?? input.price_paise) || 0)),
    stock: Math.max(0, Math.round(Number(input.stock) || 0)),
    category: String(input.category || "current-affairs").trim(),
    author: String(input.author || "").trim(),
    publisher: String(input.publisher || "").trim(),
    isbn: String(input.isbn || "").trim(),
    sku: String(input.sku || "").trim(),
    purchase_cost_paise: input.purchase_cost_paise == null ? null : Math.max(0, Math.round(Number(input.purchase_cost_paise) || 0)),
    low_stock_threshold: Math.max(0, Math.round(Number(input.low_stock_threshold) || 5)),
    language: String(input.language || "English").trim(),
    pages: Math.max(0, Math.round(Number(input.pages) || 0)),
    edition: String(input.edition || "").trim(),
    format: String(input.format || "Paperback").trim(),
    featured: input.featured === true,
    image_url: input.image_url || null,
    finishes: input.finishes || [],
    styles: input.styles || [],
    lengths: input.lengths || [],
    weight_grams: Math.max(1, Math.round(Number(input.weight_grams) || 200)),
    length: Math.max(0.1, Number(input.length) || 10),
    breadth: Math.max(0.1, Number(input.breadth) || 10),
    height: Math.max(0.1, Number(input.height) || 5),
    active: input.active !== false,
  };
  if (!row.name) throw Object.assign(new Error("name is required"), { status: 400 });

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("products").insert(row).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return normalizeProduct(data);
  }

  const local = readLocal();
  if (local.some((p) => p.slug === slug)) {
    throw Object.assign(new Error("slug already exists"), { status: 400 });
  }
  const created = { ...row, id: randomUUID(), created_at: new Date().toISOString() };
  local.unshift(created);
  writeLocal(local);
  return normalizeProduct(created);
}

export async function updateProduct(id, patch) {
  const allowed = [
    "name",
    "description",
    "tagline",
    "price_paise",
    "mrp_paise",
    "stock",
    "category",
    "author",
    "publisher",
    "isbn",
    "sku",
    "purchase_cost_paise",
    "low_stock_threshold",
    "language",
    "pages",
    "edition",
    "format",
    "featured",
    "image_url",
    "finishes",
    "styles",
    "lengths",
    "active",
    "slug",
    "weight_grams",
    "length",
    "breadth",
    "height",
  ];
  const updates = {};
  for (const k of allowed) {
    if (patch[k] !== undefined) updates[k] = patch[k];
  }
  if (updates.price_paise != null) updates.price_paise = Math.max(0, Math.round(Number(updates.price_paise)));
  if (updates.mrp_paise != null) updates.mrp_paise = Math.max(0, Math.round(Number(updates.mrp_paise)));
  if (updates.stock != null) updates.stock = Math.max(0, Math.round(Number(updates.stock)));
  if (updates.pages != null) updates.pages = Math.max(0, Math.round(Number(updates.pages)));
  if (updates.weight_grams != null) updates.weight_grams = Math.max(1, Math.round(Number(updates.weight_grams)));
  if (updates.length != null) updates.length = Math.max(0.1, Number(updates.length));
  if (updates.breadth != null) updates.breadth = Math.max(0.1, Number(updates.breadth));
  if (updates.height != null) updates.height = Math.max(0.1, Number(updates.height));
  if (updates.purchase_cost_paise != null) updates.purchase_cost_paise = Math.max(0, Math.round(Number(updates.purchase_cost_paise)));
  if (updates.low_stock_threshold != null) updates.low_stock_threshold = Math.max(0, Math.round(Number(updates.low_stock_threshold)));

  if (hasSupabase()) {
    const sb = getServiceClient();
    const { data, error } = await sb.from("products").update(updates).eq("id", id).select("*").single();
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return normalizeProduct(data);
  }

  const local = readLocal();
  const idx = local.findIndex((p) => p.id === id);
  if (idx === -1) throw Object.assign(new Error("Product not found"), { status: 404 });
  local[idx] = { ...local[idx], ...updates, updated_at: new Date().toISOString() };
  writeLocal(local);
  return normalizeProduct(local[idx]);
}

export async function deleteProduct(id) {
  // Soft-delete if referenced by past orders
  if (hasSupabase()) {
    const sb = getServiceClient();
    const { count } = await sb
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);

    if ((count ?? 0) > 0) {
      const product = await updateProduct(id, { active: false });
      return { deleted: false, soft: true, product };
    }
    const { error } = await sb.from("products").delete().eq("id", id);
    if (error) throw Object.assign(new Error(error.message), { status: 400 });
    return { deleted: true, soft: false };
  }

  const local = readLocal();
  const ordersPath = path.join(__dirname, "data", "store-orders.json");
  let referenced = false;
  if (fs.existsSync(ordersPath)) {
    try {
      const orders = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
      referenced = orders.some((o) => (o.items || []).some((i) => i.product_id === id || i.productId === id));
    } catch {
      /* ignore */
    }
  }
  if (referenced) {
    const product = await updateProduct(id, { active: false });
    return { deleted: false, soft: true, product };
  }
  writeLocal(local.filter((p) => p.id !== id));
  return { deleted: true, soft: false };
}

export async function reduceStock(items, orderId = null) {
  for (const item of items) {
    const product = await getProductById(item.productId || item.product_id);
    if (!product) continue;
    const qty = Math.max(0, Math.round(Number(item.qty || item.quantity || 0)));
    if (!qty) continue;
    const idempotencyKey = orderId ? `sale-${orderId}-${product.id}` : null;
    if (hasSupabase()) {
      const { error } = await getServiceClient().rpc("adjust_inventory", { p_product_id: product.id, p_delta: -qty, p_movement_type: "sale", p_reason: "Paid order", p_order_id: orderId || null, p_idempotency_key: idempotencyKey, p_admin_user_id: null });
      if (error) throw Object.assign(new Error(error.message), { status: 400 });
    } else {
      const next = product.stock - qty;
      if (next < 0) throw Object.assign(new Error(`Insufficient stock for ${product.name}`), { status: 400 });
      await updateProduct(product.id, { stock: next });
    }
  }
}
