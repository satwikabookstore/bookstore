import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, BookPlus, Download, Edit3, ImagePlus, RefreshCw, Search, Trash2, Upload } from "lucide-react";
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
import {
  createAdminProduct,
  deleteAdminProduct,
  fetchAdminCategories,
  fetchAdminProducts,
  updateAdminProduct,
  uploadProductImage,
} from "@/lib/admin-api";
import { useCatalog } from "@/lib/catalog";
import { makeBookCover, mapApiProduct, type BookCategory } from "@/lib/products";
import { bookstoreCategories, bookstoreProducts } from "@/lib/public-catalog";

export const Route = createFileRoute("/admin/products")({
  head: () => ({ meta: [{ title: "Books — Satwika Book Store Admin" }, { name: "robots", content: "noindex" }] }),
  component: AdminBooks,
});

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  tagline?: string;
  description: string;
  price_paise: number;
  mrp_paise?: number;
  stock: number;
  category: string;
  author?: string;
  publisher?: string;
  isbn?: string;
  sku?: string;
  purchase_cost_paise?: number | null;
  low_stock_threshold?: number;
  language?: string;
  pages?: number;
  edition?: string;
  format?: string;
  featured?: boolean;
  image_url: string | null;
  active: boolean;
  weight_grams?: number;
  length?: number;
  breadth?: number;
  height?: number;
};

const emptyForm = {
  name: "",
  tagline: "",
  author: "",
  publisher: "",
  isbn: "",
  sku: "",
  purchase_cost_rupees: "",
  low_stock_threshold: "5",
  language: "English",
  pages: "",
  edition: "",
  format: "Paperback",
  description: "",
  price_rupees: "",
  mrp_rupees: "",
  stock: "0",
  category: "",
  image_url: "",
  featured: false,
  active: true,
  weight_grams: "500",
  length: "24",
  breadth: "18",
  height: "3",
};

function AdminBooks() {
  const { refresh } = useCatalog();
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<BookCategory[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [importing, setImporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPricePercent, setBulkPricePercent] = useState("");

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [productData, categoryData] = await Promise.all([fetchAdminProducts(), fetchAdminCategories()]);
      const nextCategories = bookstoreCategories((categoryData.categories || []) as BookCategory[], false);
      const rawRows = (productData.products || []) as ProductRow[];
      const bookIds = new Set(
        bookstoreProducts(rawRows.map((row) => mapApiProduct(row as unknown as Record<string, unknown>)), false)
          .map((book) => book.id),
      );
      setRows(rawRows.filter((row) => bookIds.has(row.id)));
      setCategories(nextCategories);
      setForm((current) => current.category ? current : { ...current, category: nextCategories.find((item) => item.active)?.slug || "" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load the catalog";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((book) => (!needle || `${book.name} ${book.author} ${book.publisher} ${book.isbn} ${book.sku || ""} ${book.category}`.toLowerCase().includes(needle)) && (statusFilter === "all" || (statusFilter === "active" && book.active) || (statusFilter === "inactive" && !book.active) || (statusFilter === "low" && book.stock > 0 && book.stock <= (book.low_stock_threshold ?? 5)) || (statusFilter === "out" && book.stock === 0)));
  }, [rows, query, statusFilter]);

  const exportCsv = () => { const header = "name,sku,isbn,author,publisher,price_rupees,mrp_rupees,stock,low_stock_threshold,purchase_cost_rupees,category\n"; const csv = header + rows.map((b) => [b.name, b.sku || "", b.isbn || "", b.author || "", b.publisher || "", b.price_paise / 100, (b.mrp_paise || b.price_paise) / 100, b.stock, b.low_stock_threshold ?? 5, b.purchase_cost_paise == null ? "" : b.purchase_cost_paise / 100, b.category].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); const a = document.createElement("a"); a.href = url; a.download = "catalogue.csv"; a.click(); URL.revokeObjectURL(url); };
  const importCsv = async (file: File | null) => { if (!file) return; setImporting(true); try { const text = await file.text(); const lines = text.split(/\r?\n/).filter(Boolean); if (lines.length < 2) throw new Error("CSV has no product rows"); const parse = (line: string) => (line.match(/("(?:[^"]|"")*"|[^,]*)/g) || []).filter((_, i, a) => i < a.length - 1).map((v) => v.startsWith('"') ? v.slice(1, -1).replaceAll('""', '"') : v); const headers = parse(lines[0]).map((v) => v.trim().toLowerCase()); let created = 0; for (const line of lines.slice(1)) { const cells = parse(line); const row = Object.fromEntries(headers.map((h, i) => [h, cells[i] || ""])); if (!row.name) continue; await createAdminProduct({ name: row.name, sku: row.sku, isbn: row.isbn, author: row.author, publisher: row.publisher, price_paise: Math.round(Number(row.price_rupees || 0) * 100), mrp_paise: Math.round(Number(row.mrp_rupees || row.price_rupees || 0) * 100), stock: Math.max(0, Math.round(Number(row.stock || 0))), low_stock_threshold: Math.max(0, Math.round(Number(row.low_stock_threshold || 5))), purchase_cost_paise: row.purchase_cost_rupees ? Math.round(Number(row.purchase_cost_rupees) * 100) : null, category: row.category || categories[0]?.slug, active: true }); created++; } toast.success(`${created} catalogue rows imported`); await load(); await refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : "CSV import failed"); } finally { setImporting(false); } };
  const applyBulkPrice = async () => { const percent = Number(bulkPricePercent); if (!selectedIds.length || !Number.isFinite(percent) || percent === 0) return toast.error("Select books and enter a non-zero percentage"); setSaving(true); try { await Promise.all(selectedIds.map((id) => { const book = rows.find((row) => row.id === id); if (!book) return Promise.resolve(); const price = Math.max(0, Math.round(book.price_paise * (1 + percent / 100))); const mrp = Math.max(price, Math.round((book.mrp_paise || book.price_paise) * (1 + percent / 100))); return updateAdminProduct(id, { price_paise: price, mrp_paise: mrp }); })); toast.success(`Updated prices for ${selectedIds.length} books`); setSelectedIds([]); setBulkPricePercent(""); await load(); await refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : "Bulk price update failed"); } finally { setSaving(false); } };

  const resetForm = () => {
    setEditingId(null);
    setForm({ ...emptyForm, category: categories.find((item) => item.active)?.slug || categories[0]?.slug || "" });
  };

  const startEdit = (book: ProductRow) => {
    setEditingId(book.id);
    setForm({
      name: book.name,
      tagline: book.tagline || "",
      author: book.author || "",
      publisher: book.publisher || "",
      isbn: book.isbn || "",
      sku: book.sku || "",
      purchase_cost_rupees: book.purchase_cost_paise == null ? "" : String(book.purchase_cost_paise / 100),
      low_stock_threshold: String(book.low_stock_threshold ?? 5),
      language: book.language || "English",
      pages: book.pages ? String(book.pages) : "",
      edition: book.edition || "",
      format: book.format || "Paperback",
      description: book.description || "",
      price_rupees: String(book.price_paise / 100),
      mrp_rupees: String((book.mrp_paise || book.price_paise) / 100),
      stock: String(book.stock),
      category: book.category || categories[0]?.slug || "",
      image_url: book.image_url || "",
      featured: Boolean(book.featured),
      active: book.active,
      weight_grams: String(book.weight_grams ?? 500),
      length: String(book.length ?? 24),
      breadth: String(book.breadth ?? 18),
      height: String(book.height ?? 3),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const upload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadProductImage(file);
      setForm((current) => ({ ...current, image_url: url }));
      toast.success("Book cover uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cover upload failed");
    } finally {
      setUploading(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.category) {
      toast.error("Create or select a category first");
      return;
    }
    const price = Math.round(Number(form.price_rupees) * 100);
    const mrp = Math.round(Number(form.mrp_rupees || form.price_rupees) * 100);
    if (mrp < price) {
      toast.error("MRP must be equal to or higher than the sale price");
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        tagline: form.tagline.trim(),
        author: form.author.trim(),
        publisher: form.publisher.trim(),
        isbn: form.isbn.trim(),
        sku: form.sku.trim(),
        purchase_cost_paise: form.purchase_cost_rupees ? Math.round(Number(form.purchase_cost_rupees) * 100) : null,
        low_stock_threshold: Math.max(0, Math.round(Number(form.low_stock_threshold) || 5)),
        language: form.language.trim(),
        pages: Math.max(0, Math.round(Number(form.pages) || 0)),
        edition: form.edition.trim(),
        format: form.format.trim(),
        description: form.description.trim(),
        price_paise: price,
        mrp_paise: mrp,
        stock: Math.max(0, Math.round(Number(form.stock) || 0)),
        category: form.category,
        image_url: form.image_url || null,
        featured: form.featured,
        active: form.active,
        weight_grams: Math.max(1, Math.round(Number(form.weight_grams) || 500)),
        length: Math.max(0.1, Number(form.length) || 24),
        breadth: Math.max(0.1, Number(form.breadth) || 18),
        height: Math.max(0.1, Number(form.height) || 3),
        finishes: [],
        styles: [],
        lengths: [],
      };
      if (editingId) {
        delete (body as Record<string, unknown>).stock;
        await updateAdminProduct(editingId, body);
        toast.success("Book updated");
      } else {
        await createAdminProduct(body);
        toast.success("Book added to the store");
      }
      resetForm();
      await load();
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the book");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      const result = await deleteAdminProduct(deleteId);
      toast.success(result.soft ? "Book hidden because it appears in past orders" : "Book deleted");
      setDeleteId(null);
      await load();
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the book");
    }
  };

  const preview = form.image_url || makeBookCover(form.name || "New Book", form.author || "Author", form.category || "books");

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold text-primary">Catalog</p><h1 className="mt-1 text-3xl font-black">Books</h1><p className="mt-1 text-sm text-muted-foreground">Add books, assign a category, manage pricing and stock.</p></div>
        <div className="flex gap-2"><span className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">{rows.length} books</span><span className="rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-bold text-emerald-800">{rows.filter((book) => book.active).length} live</span></div>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0" /><div><p className="font-extrabold">Book database needs attention</p><p className="mt-1 text-sm">{loadError}</p></div></div>
          <Button type="button" variant="outline" onClick={() => void load()}><RefreshCw className="size-4" />Retry</Button>
        </div>
      )}

      <form onSubmit={save} className="rounded-2xl border bg-card p-5 shadow-sm md:p-6">
        <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><BookPlus className="size-5" /></span><div><h2 className="text-lg font-extrabold">{editingId ? "Edit book" : "Add a new book"}</h2><p className="text-xs text-muted-foreground">Fields marked with * are required.</p></div></div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[180px_1fr]">
          <div>
            <div className="aspect-[3/4] overflow-hidden rounded-xl border bg-secondary p-2"><img src={preview} alt="Book cover preview" className="size-full rounded-lg object-cover" /></div>
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-3 text-sm font-bold text-primary hover:bg-primary/5"><ImagePlus className="size-4" />{uploading ? "Uploading…" : "Upload cover"}<input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(event) => void upload(event.target.files?.[0] ?? null)} /></label>
            {form.image_url && <button type="button" onClick={() => setForm({ ...form, image_url: "" })} className="mt-2 w-full text-xs font-semibold text-muted-foreground underline">Remove custom cover</button>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="admin-label md:col-span-2">Book title *<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="admin-input" placeholder="Book title" /></label>
            <label className="admin-label">Author<input value={form.author} onChange={(event) => setForm({ ...form, author: event.target.value })} className="admin-input" placeholder="Author name" /></label>
            <label className="admin-label">Publisher<input value={form.publisher} onChange={(event) => setForm({ ...form, publisher: event.target.value })} className="admin-input" placeholder="Publisher" /></label>
            <label className="admin-label">Category *<select required value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="admin-input"><option value="" disabled>Select category</option>{categories.map((category) => <option key={category.id} value={category.slug}>{category.name}{category.active ? "" : " (hidden)"}</option>)}</select>{categories.length === 0 && <span className="mt-1 text-xs text-red-600">Create a category before adding books. <Link to="/admin/categories" className="font-bold underline">Open categories</Link></span>}</label>
            <label className="admin-label">ISBN<input value={form.isbn} onChange={(event) => setForm({ ...form, isbn: event.target.value })} className="admin-input" placeholder="978…" /></label>
            <label className="admin-label">SKU<input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} className="admin-input" placeholder="BOOK-001" /></label>
            <label className="admin-label">Sale price (₹) *<input required type="number" min="0" step="0.01" value={form.price_rupees} onChange={(event) => setForm({ ...form, price_rupees: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">MRP (₹) *<input required type="number" min="0" step="0.01" value={form.mrp_rupees} onChange={(event) => setForm({ ...form, mrp_rupees: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Stock *<input required type="number" min="0" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Purchase cost (₹)<input type="number" min="0" step="0.01" value={form.purchase_cost_rupees} onChange={(event) => setForm({ ...form, purchase_cost_rupees: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Low-stock threshold<input type="number" min="0" value={form.low_stock_threshold} onChange={(event) => setForm({ ...form, low_stock_threshold: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Language<input value={form.language} onChange={(event) => setForm({ ...form, language: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Pages<input type="number" min="0" value={form.pages} onChange={(event) => setForm({ ...form, pages: event.target.value })} className="admin-input" /></label>
            <label className="admin-label">Edition<input value={form.edition} onChange={(event) => setForm({ ...form, edition: event.target.value })} className="admin-input" placeholder="e.g. 5th Edition" /></label>
            <label className="admin-label">Format<select value={form.format} onChange={(event) => setForm({ ...form, format: event.target.value })} className="admin-input"><option>Paperback</option><option>Hardcover</option><option>Spiral bound</option><option>Study notes</option></select></label>
            <label className="admin-label md:col-span-2">Short tagline<input value={form.tagline} onChange={(event) => setForm({ ...form, tagline: event.target.value })} className="admin-input" placeholder="One-line reason to choose this book" /></label>
            <label className="admin-label md:col-span-2">Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="admin-input min-h-28 py-3" placeholder="What the book covers, who it is for, and what is included" /></label>
          </div>
        </div>

        <details className="mt-6 rounded-xl border bg-secondary/25 p-4">
          <summary className="cursor-pointer text-sm font-extrabold">Shipping dimensions</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-4"><label className="admin-label">Weight (g)<input type="number" min="1" value={form.weight_grams} onChange={(event) => setForm({ ...form, weight_grams: event.target.value })} className="admin-input" /></label><label className="admin-label">Length (cm)<input type="number" min="0.1" step="0.1" value={form.length} onChange={(event) => setForm({ ...form, length: event.target.value })} className="admin-input" /></label><label className="admin-label">Breadth (cm)<input type="number" min="0.1" step="0.1" value={form.breadth} onChange={(event) => setForm({ ...form, breadth: event.target.value })} className="admin-input" /></label><label className="admin-label">Height (cm)<input type="number" min="0.1" step="0.1" value={form.height} onChange={(event) => setForm({ ...form, height: event.target.value })} className="admin-input" /></label></div>
        </details>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} className="size-4 accent-primary" /> Visible in store</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} className="size-4 accent-primary" /> Featured book</label>
          <Button type="submit" variant="ink" disabled={saving || categories.length === 0}>{saving ? "Saving…" : editingId ? "Update book" : "Add book"}</Button>
          {editingId && <Button type="button" variant="outline" onClick={resetForm}>Cancel</Button>}
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><h2 className="font-extrabold">Book inventory</h2><div className="flex flex-wrap gap-2"><label className="flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-2 text-xs font-bold"><Upload className="size-3" />{importing ? "Importing…" : "Import CSV"}<input type="file" accept=".csv,text/csv" className="sr-only" disabled={importing} onChange={(e) => void importCsv(e.target.files?.[0] || null)} /></label><Button type="button" size="sm" variant="outline" onClick={exportCsv}><Download className="size-4" />Export CSV</Button><input type="number" className="h-10 w-28 rounded-lg border px-2 text-sm" placeholder="Price %" value={bulkPricePercent} onChange={(e) => setBulkPricePercent(e.target.value)} /><Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void applyBulkPrice()}>Bulk price</Button><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-lg border px-2 text-sm"><option value="all">All status</option><option value="active">Live</option><option value="inactive">Hidden</option><option value="low">Low stock</option><option value="out">Out of stock</option></select><label className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} className="h-10 w-full rounded-lg border pl-9 pr-3 text-sm" placeholder="Search title, SKU, author or ISBN" /></label></div></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-secondary/60 text-xs font-bold uppercase tracking-wider text-muted-foreground"><tr><th className="p-4"><input type="checkbox" checked={filtered.length > 0 && filtered.every((book) => selectedIds.includes(book.id))} onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((book) => book.id) : [])} /></th><th className="p-4">Book</th><th className="p-4">Category</th><th className="p-4">Price</th><th className="p-4">Stock</th><th className="p-4">Status</th><th className="p-4 text-right">Actions</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading books…</td></tr>}
              {!loading && filtered.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No books found.</td></tr>}
              {filtered.map((book) => {
                const mapped = mapApiProduct(book as unknown as Record<string, unknown>);
                const categoryName = categories.find((category) => category.slug === book.category)?.name || book.category;
                const completeness = [book.name, book.author, book.publisher, book.isbn, book.description, book.image_url, book.category, book.price_paise, book.mrp_paise, book.weight_grams, book.length, book.breadth, book.height].filter((value) => value !== null && value !== undefined && String(value).trim() !== "").length;
                const completenessPercent = Math.round((completeness / 13) * 100);
                return (
                  <tr key={book.id} className="border-t hover:bg-secondary/30">
                    <td className="p-4"><input type="checkbox" checked={selectedIds.includes(book.id)} onChange={(e) => setSelectedIds((ids) => e.target.checked ? [...ids, book.id] : ids.filter((id) => id !== book.id))} /></td>
                    <td className="p-4"><div className="flex items-center gap-3"><img src={mapped.images[0]} alt="" className="h-16 w-12 rounded object-cover shadow-sm" /><div><p className="max-w-xs font-bold text-slate-900">{book.name}</p><p className="mt-1 text-xs text-muted-foreground">{book.author || "No author"}</p><p className="font-mono text-[0.68rem] text-muted-foreground">{book.slug}</p></div></div></td>
                    <td className="p-4"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{categoryName}</span></td>
                    <td className="p-4"><p className="font-bold">₹{(book.price_paise / 100).toFixed(0)}</p>{Boolean(book.mrp_paise && book.mrp_paise > book.price_paise) && <p className="text-xs text-muted-foreground line-through">₹{((book.mrp_paise || 0) / 100).toFixed(0)}</p>}</td>
                    <td className="p-4"><span className={book.stock <= 5 ? "font-bold text-amber-700" : "font-semibold"}>{book.stock}</span></td>
                    <td className="p-4"><div className="flex flex-col items-start gap-1"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${book.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{book.active ? "Live" : "Hidden"}</span><span className={`text-xs font-semibold ${completenessPercent < 70 ? "text-amber-700" : "text-muted-foreground"}`}>{completenessPercent}% catalogue complete</span>{book.featured && <span className="text-xs font-bold text-amber-700">Featured</span>}</div></td>
                    <td className="p-4"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => startEdit(book)}><Edit3 className="size-4" />Edit</Button><Button type="button" size="sm" variant="outline" onClick={() => setDeleteId(book.id)}><Trash2 className="size-4" />Delete</Button></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AlertDialog open={Boolean(deleteId)} onOpenChange={(open) => !open && setDeleteId(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this book?</AlertDialogTitle><AlertDialogDescription>If the book appears in a past order, it will be hidden instead so order history remains complete.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
