import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Edit3, FolderPlus, RefreshCw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { useCatalog } from "@/lib/catalog";
import {
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminCategories,
  updateAdminCategory,
} from "@/lib/admin-api";
import { bookstoreCategories } from "@/lib/public-catalog";
import type { BookCategory } from "@/lib/products";

export const Route = createFileRoute("/admin/categories")({
  head: () => ({ meta: [{ title: "Categories — Satwika Book Store Admin" }, { name: "robots", content: "noindex" }] }),
  component: AdminCategories,
});

const emptyForm = { name: "", description: "", sort_order: "0", active: true };

function AdminCategories() {
  const { refresh } = useCatalog();
  const [rows, setRows] = useState<BookCategory[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAdminCategories();
      setRows(bookstoreCategories(data.categories || [], false));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load categories";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => !needle || `${row.name} ${row.slug} ${row.description}`.toLowerCase().includes(needle));
  }, [rows, query]);

  const reset = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const startEdit = (category: BookCategory) => {
    setEditingId(category.id);
    setForm({
      name: category.name,
      description: category.description || "",
      sort_order: String(category.sort_order || 0),
      active: category.active,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim(),
        sort_order: Math.max(0, Math.round(Number(form.sort_order) || 0)),
        active: form.active,
      };
      if (editingId) {
        await updateAdminCategory(editingId, body);
        toast.success("Category updated");
      } else {
        await createAdminCategory(body);
        toast.success("Category created");
      }
      reset();
      await load();
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save category");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      const result = await deleteAdminCategory(deleteId);
      toast.success(result.soft ? "Category deactivated because books use it" : "Category deleted");
      setDeleteId(null);
      await load();
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete category");
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold text-primary">Catalog</p><h1 className="mt-1 text-3xl font-black">Book categories</h1><p className="mt-1 text-sm text-muted-foreground">Create the category choices customers see in the store.</p></div>
        <span className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">{rows.length} categories</span>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0" /><div><p className="font-extrabold">Category database needs attention</p><p className="mt-1 text-sm">{loadError}</p></div></div>
          <Button type="button" variant="outline" onClick={() => void load()}><RefreshCw className="size-4" />Retry</Button>
        </div>
      )}

      <form onSubmit={save} className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><FolderPlus className="size-5" /></span><div><h2 className="text-lg font-extrabold">{editingId ? "Edit category" : "Add a category"}</h2><p className="text-xs text-muted-foreground">The URL slug is generated automatically.</p></div></div>
        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_2fr_140px]">
          <label className="admin-label">Category name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="admin-input" placeholder="e.g. Science" /></label>
          <label className="admin-label">Description<input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="admin-input" placeholder="Short description shown to customers" /></label>
          <label className="admin-label">Display order<input type="number" min="0" value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: event.target.value })} className="admin-input" /></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} className="size-4 accent-primary" /> Visible in store</label>
          <Button type="submit" variant="ink" disabled={saving}>{saving ? "Saving…" : editingId ? "Update category" : "Add category"}</Button>
          {editingId && <Button type="button" variant="outline" onClick={reset}>Cancel</Button>}
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <h2 className="font-extrabold">Category list</h2>
          <label className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} className="h-10 w-full rounded-lg border pl-9 pr-3 text-sm" placeholder="Search categories" /></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-secondary/60 text-xs font-bold uppercase tracking-wider text-muted-foreground"><tr><th className="p-4">Order</th><th className="p-4">Category</th><th className="p-4">Description</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Loading categories…</td></tr>}
              {!loading && filtered.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No categories found.</td></tr>}
              {filtered.map((category) => (
                <tr key={category.id} className="border-t hover:bg-secondary/30">
                  <td className="p-4 font-bold text-muted-foreground">{category.sort_order}</td>
                  <td className="p-4"><p className="font-bold text-slate-900">{category.name}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{category.slug}</p></td>
                  <td className="max-w-md p-4 text-muted-foreground">{category.description || "—"}</td>
                  <td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${category.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{category.active ? "Active" : "Hidden"}</span></td>
                  <td className="p-4"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => startEdit(category)}><Edit3 className="size-4" />Edit</Button><Button type="button" size="sm" variant="outline" onClick={() => setDeleteId(category.id)}><Trash2 className="size-4" />Delete</Button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AlertDialog open={Boolean(deleteId)} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this category?</AlertDialogTitle><AlertDialogDescription>If books already use it, the category will be hidden instead so existing catalog and order data remain valid.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
