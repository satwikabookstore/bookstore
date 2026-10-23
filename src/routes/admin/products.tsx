import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  createAdminProduct,
  deleteAdminProduct,
  fetchAdminProducts,
  updateAdminProduct,
  uploadProductImage,
} from "@/lib/admin-api";
import { useCatalog } from "@/lib/catalog";
import { mapApiProduct, PLACEHOLDER_IMAGE } from "@/lib/products";

export const Route = createFileRoute("/admin/products")({
  head: () => ({
    meta: [{ title: "Products — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminProducts,
});

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price_paise: number;
  stock: number;
  category: string;
  image_url: string | null;
  active: boolean;
  weight_grams?: number;
  length?: number;
  breadth?: number;
  height?: number;
};

const emptyForm = {
  name: "",
  description: "",
  price_rupees: "",
  stock: "0",
  category: "pendants",
  image_url: "",
  active: true,
  weight_grams: "200",
  length: "10",
  breadth: "10",
  height: "5",
};

function AdminProducts() {
  const queryClient = useQueryClient();
  const { refresh } = useCatalog();
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminProducts();
      setRows(data.products || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const startEdit = (p: ProductRow) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      description: p.description || "",
      price_rupees: String(p.price_paise / 100),
      stock: String(p.stock),
      category: p.category || "pendants",
      image_url: p.image_url || "",
      active: p.active,
      weight_grams: String(p.weight_grams ?? 200),
      length: String(p.length ?? 10),
      breadth: String(p.breadth ?? 10),
      height: String(p.height ?? 5),
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const onUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const { url } = await uploadProductImage(file);
      setForm((f) => ({ ...f, image_url: url }));
      toast.success("Image uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim(),
        price_paise: Math.round(parseFloat(form.price_rupees || "0") * 100),
        stock: Math.round(Number(form.stock) || 0),
        category: form.category,
        image_url: form.image_url || null,
        active: form.active,
        weight_grams: Math.round(Number(form.weight_grams) || 200),
        length: Number(form.length) || 10,
        breadth: Number(form.breadth) || 10,
        height: Number(form.height) || 5,
      };
      if (editingId) {
        await updateAdminProduct(editingId, body);
        toast.success("Product updated");
      } else {
        await createAdminProduct(body);
        toast.success("Product created");
      }
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      await refresh();
      resetForm();
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      const result = await deleteAdminProduct(deleteId);
      toast.success(result.soft === false && result.deleted ? "Deleted" : "Deactivated (used in past orders)");
      setDeleteId(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl">Products</h1>
        <p className="mt-1 text-sm text-muted-foreground">Add, edit, or deactivate catalog items</p>
      </div>

      <form onSubmit={onSave} className="grid gap-4 border bg-card p-5 md:grid-cols-2">
        <h2 className="font-serif text-xl md:col-span-2">{editingId ? "Edit product" : "Add product"}</h2>
        <label className="text-xs tracking-wider uppercase">
          Name
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Price (INR)
          <input
            required
            type="number"
            min="0"
            step="0.01"
            value={form.price_rupees}
            onChange={(e) => setForm({ ...form, price_rupees: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase md:col-span-2">
          Description
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="mt-1 min-h-20 w-full border px-3 py-2 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Stock
          <input
            type="number"
            min="0"
            value={form.stock}
            onChange={(e) => setForm({ ...form, stock: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Category
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          >
            <option value="pendants">Pendants</option>
            <option value="chains">Chains</option>
            <option value="layered">Layered</option>
            <option value="chokers">Chokers</option>
          </select>
        </label>
        <label className="text-xs tracking-wider uppercase md:col-span-2">
          Image
          <input
            type="file"
            accept="image/*"
            className="mt-1 block w-full text-sm normal-case"
            onChange={(e) => void onUpload(e.target.files?.[0] ?? null)}
          />
          {form.image_url && (
            <img src={form.image_url} alt="" className="mt-2 h-20 border object-cover" />
          )}
        </label>
        <label className="text-xs tracking-wider uppercase">
          Weight (g)
          <input
            type="number"
            min="1"
            value={form.weight_grams}
            onChange={(e) => setForm({ ...form, weight_grams: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          L × B × H (cm)
          <div className="mt-1 grid grid-cols-3 gap-2">
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={form.length}
              onChange={(e) => setForm({ ...form, length: e.target.value })}
              className="h-10 border px-3 text-sm normal-case"
              placeholder="L"
            />
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={form.breadth}
              onChange={(e) => setForm({ ...form, breadth: e.target.value })}
              className="h-10 border px-3 text-sm normal-case"
              placeholder="B"
            />
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={form.height}
              onChange={(e) => setForm({ ...form, height: e.target.value })}
              className="h-10 border px-3 text-sm normal-case"
              placeholder="H"
            />
          </div>
        </label>
        <label className="flex items-center gap-2 text-sm normal-case md:col-span-2">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.checked })}
          />
          Active (visible in store)
        </label>
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit" variant="ink" disabled={saving}>
            {saving ? "Saving…" : editingId ? "Update" : "Add product"}
          </Button>
          {editingId && (
            <Button type="button" variant="outline" onClick={resetForm}>
              Cancel
            </Button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-secondary/60 text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3">Image</th>
              <th className="p-3">Name</th>
              <th className="p-3">Price (INR)</th>
              <th className="p-3">Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="p-6 text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-muted-foreground">
                  No products yet.
                </td>
              </tr>
            )}
            {rows.map((p) => {
              // Use catalog photos when no custom image_url is uploaded yet
              const thumb =
                p.image_url ||
                mapApiProduct(p as unknown as Record<string, unknown>).images[0] ||
                PLACEHOLDER_IMAGE;
              return (
              <tr key={p.id} className="border-b last:border-0">
                <td className="p-3">
                  <img
                    src={thumb}
                    alt=""
                    className="size-12 object-cover"
                  />
                </td>
                <td className="p-3">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.slug}</p>
                </td>
                <td className="p-3">₹{(p.price_paise / 100).toFixed(2)}</td>
                <td className="p-3">{p.stock}</td>
                <td className="p-3">
                  <span className={p.active ? "text-success" : "text-muted-foreground"}>
                    {p.active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => startEdit(p)}>
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setDeleteId(p.id)}>
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AlertDialog open={Boolean(deleteId)} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete product?</AlertDialogTitle>
            <AlertDialogDescription>
              If this product appears in past orders it will be soft-deleted (set inactive) so order
              history stays intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
