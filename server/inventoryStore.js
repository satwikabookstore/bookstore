import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getServiceClient, hasSupabase } from "./supabase.js";
import { getProductById, listProducts } from "./productStore.js";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "inventory-movements.json");
const types = new Set(["adjustment_in", "adjustment_out", "restock", "damage", "return"]);
function localRows() { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return []; } }
function save(rows) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(rows, null, 2)); }

export async function listInventory() {
  if (hasSupabase()) {
    const { data, error } = await getServiceClient().from("products").select("id,name,slug,sku,isbn,stock,reserved_stock,damaged_stock,low_stock_threshold,purchase_cost_paise,active").order("name");
    if (error) throw Object.assign(new Error(error.message), { status: 500 });
    return data || [];
  }
  return (await listProducts({ includeInactive: true })).map((p) => ({ ...p, sku: p.sku || "", reserved_stock: p.reserved_stock || 0, damaged_stock: p.damaged_stock || 0, low_stock_threshold: p.low_stock_threshold ?? 5, purchase_cost_paise: p.purchase_cost_paise ?? null }));
}
export async function listMovements(productId) {
  if (hasSupabase()) {
    let q = getServiceClient().from("inventory_movements").select("*,products(name,sku)").order("created_at", { ascending: false }).limit(200);
    if (productId) q = q.eq("product_id", productId);
    const { data, error } = await q; if (error) throw Object.assign(new Error(error.message), { status: 500 }); return data || [];
  }
  return localRows().filter((m) => !productId || m.product_id === productId).slice(0, 200);
}
export async function adjustInventory(input, adminUserId = null) {
  const id = String(input.product_id || ""); const delta = Math.trunc(Number(input.quantity_change));
  if (!id || !Number.isInteger(delta) || delta === 0) throw Object.assign(new Error("product_id and non-zero quantity_change are required"), { status: 400 });
  const movementType = String(input.movement_type || (delta > 0 ? "adjustment_in" : "adjustment_out"));
  if (!types.has(movementType)) throw Object.assign(new Error("Invalid inventory movement type"), { status: 400 });
  const key = input.idempotency_key ? String(input.idempotency_key) : randomUUID();
  if (hasSupabase()) {
    const { data, error } = await getServiceClient().rpc("adjust_inventory", { p_product_id: id, p_delta: delta, p_movement_type: movementType, p_reason: String(input.reason || ""), p_order_id: input.order_id || null, p_idempotency_key: key, p_admin_user_id: adminUserId });
    if (error) throw Object.assign(new Error(error.message), { status: 400 }); return data;
  }
  const product = await getProductById(id); if (!product) throw Object.assign(new Error("Product not found"), { status: 404 });
  const rows = localRows(); const prior = rows.find((r) => r.idempotency_key === key); if (prior) return { movement: prior, duplicate: true };
  if (product.stock + delta < 0) throw Object.assign(new Error("stock cannot become negative"), { status: 400 });
  const movement = { id: randomUUID(), product_id: id, previous_quantity: product.stock, quantity_change: delta, updated_quantity: product.stock + delta, movement_type: movementType, reason: String(input.reason || ""), admin_user_id: adminUserId, idempotency_key: key, created_at: new Date().toISOString() };
  const { updateProduct } = await import("./productStore.js"); await updateProduct(id, { stock: product.stock + delta }); rows.unshift(movement); save(rows); return { movement, duplicate: false };
}
