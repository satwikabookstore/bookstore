import { createFileRoute } from "@tanstack/react-router";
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
  createAdminReview,
  deleteAdminReview,
  fetchAdminProducts,
  fetchAdminReviews,
  updateAdminReview,
  uploadReviewImage,
} from "@/lib/admin-api";

export const Route = createFileRoute("/admin/reviews")({
  head: () => ({
    meta: [{ title: "Reviews — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminReviews,
});

type ReviewRow = {
  id: string;
  customer_name: string;
  city: string;
  rating: number;
  body: string;
  image_url: string;
  product_id?: string | null;
  product_name?: string | null;
  source: string;
  verified: boolean;
  permission: boolean;
  published: boolean;
  review_date: string;
};

type ProductOpt = { id: string; name: string; slug: string };

const emptyForm = {
  customer_name: "",
  city: "",
  rating: "5",
  body: "",
  image_url: "",
  product_id: "",
  source: "website",
  verified: true,
  permission: false,
  published: false,
  review_date: new Date().toISOString().slice(0, 10),
};

function AdminReviews() {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [e, prods] = await Promise.all([fetchAdminReviews(), fetchAdminProducts()]);
      console.log("Fetched reviews:", e.reviews);
      setRows(e.reviews || []);
      setProducts(
        (prods.products || []).map((p: { id: string; name: string; slug: string }) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
        })),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const startEdit = (r: ReviewRow) => {
    setEditingId(r.id);
    setForm({
      customer_name: r.customer_name,
      city: r.city || "",
      rating: String(r.rating),
      body: r.body,
      image_url: r.image_url,
      product_id: r.product_id || "",
      source: r.source || "website",
      verified: r.verified,
      permission: r.permission,
      published: r.published,
      review_date: r.review_date?.slice(0, 10) || emptyForm.review_date,
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const onUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const { url } = await uploadReviewImage(file);
      setForm((f) => ({ ...f, image_url: url }));
      toast.success("Image uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.published && !form.permission) {
      toast.error("Customer permission is required before publishing");
      return;
    }
    setSaving(true);
    try {
      const body = {
        customer_name: form.customer_name.trim(),
        city: form.city.trim(),
        rating: Number(form.rating),
        body: form.body.trim(),
        image_url: form.image_url,
        product_id: form.product_id || null,
        source: form.source,
        verified: form.verified,
        permission: form.permission,
        published: form.published,
        review_date: form.review_date,
      };
      if (editingId) {
        await updateAdminReview(editingId, body);
        toast.success("Review updated");
      } else {
        await createAdminReview(body);
        toast.success("Review created");
      }
      resetForm();
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (r: ReviewRow) => {
    if (!r.published && !r.permission) {
      toast.error("Mark permission before publishing");
      return;
    }
    try {
      await updateAdminReview(r.id, { published: !r.published, permission: r.permission });
      toast.success(r.published ? "Unpublished" : "Published");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await deleteAdminReview(deleteId);
      toast.success("Deleted");
      setDeleteId(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl">Reviews</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Customer gallery for the homepage “On you” section
        </p>
      </div>

      <form onSubmit={onSave} className="grid gap-4 border bg-card p-5 md:grid-cols-2">
        <h2 className="font-serif text-xl md:col-span-2">{editingId ? "Edit review" : "Add review"}</h2>
        <label className="text-xs tracking-wider uppercase">
          Customer name
          <input
            required
            value={form.customer_name}
            onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
            placeholder="Denis S."
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          City
          <input
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
            placeholder="Mumbai"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Rating
          <select
            value={form.rating}
            onChange={(e) => setForm({ ...form, rating: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} stars
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs tracking-wider uppercase">
          Source
          <select
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          >
            <option value="website">Website</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="instagram">Instagram</option>
          </select>
        </label>
        <label className="text-xs tracking-wider uppercase md:col-span-2">
          Review text
          <textarea
            required
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            className="mt-1 min-h-24 w-full border px-3 py-2 text-sm normal-case"
            placeholder="I was afraid it would look like cheap plastic…"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Linked product (optional)
          <select
            value={form.product_id}
            onChange={(e) => setForm({ ...form, product_id: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          >
            <option value="">None</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs tracking-wider uppercase">
          Review date
          <input
            type="date"
            value={form.review_date}
            onChange={(e) => setForm({ ...form, review_date: e.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          />
        </label>
        <label className="text-xs tracking-wider uppercase md:col-span-2">
          Photo (customer selfie / WhatsApp / Instagram screenshot)
          <input
            type="file"
            accept="image/*"
            className="mt-1 block w-full text-sm normal-case"
            onChange={(e) => void onUpload(e.target.files?.[0] ?? null)}
          />
          {form.image_url && (
            <img src={form.image_url} alt="" className="mt-2 h-28 border object-cover" />
          )}
        </label>
        <label className="flex items-center gap-2 text-sm normal-case">
          <input
            type="checkbox"
            checked={form.verified}
            onChange={(e) => setForm({ ...form, verified: e.target.checked })}
          />
          Verified buyer
        </label>
        <label className="flex items-center gap-2 text-sm normal-case">
          <input
            type="checkbox"
            checked={form.permission}
            onChange={(e) => setForm({ ...form, permission: e.target.checked })}
          />
          Customer gave permission to publish
        </label>
        <label className="flex items-center gap-2 text-sm normal-case md:col-span-2">
          <input
            type="checkbox"
            checked={form.published}
            onChange={(e) => setForm({ ...form, published: e.target.checked })}
          />
          Published (visible on homepage)
        </label>
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit" variant="ink" disabled={saving}>
            {saving ? "Saving…" : editingId ? "Update" : "Add review"}
          </Button>
          {editingId && (
            <Button type="button" variant="outline" onClick={resetForm}>
              Cancel
            </Button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto border bg-card">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b bg-secondary/60 text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3">Photo</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Rating</th>
              <th className="p-3">Status</th>
              <th className="p-3">Source</th>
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
                  No reviews yet. Add the first one above.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-3">
                  <img src={r.image_url} alt="" className="size-14 object-cover" />
                </td>
                <td className="p-3">
                  <p className="font-medium">{r.customer_name}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{r.body}</p>
                </td>
                <td className="p-3">{r.rating}/5</td>
                <td className="p-3">
                  <span className={r.published ? "text-success" : "text-muted-foreground"}>
                    {r.published ? "Published" : "Draft"}
                  </span>
                  {r.verified && <span className="ml-2 text-xs">· Verified</span>}
                </td>
                <td className="p-3 capitalize">{r.source}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => startEdit(r)}>
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void togglePublish(r)}>
                      {r.published ? "Unpublish" : "Publish"}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setDeleteId(r.id)}>
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AlertDialog open={Boolean(deleteId)} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete review?</AlertDialogTitle>
            <AlertDialogDescription>This removes it from the homepage gallery.</AlertDialogDescription>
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
