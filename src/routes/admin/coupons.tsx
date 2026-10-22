import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createAdminCoupon, fetchAdminCoupons } from "@/lib/admin-api";

export const Route = createFileRoute("/admin/coupons")({
  head: () => ({
    meta: [{ title: "Coupons — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminCoupons,
});

type CouponRow = {
  id: string;
  code: string;
  discount_type: "percentage" | "flat" | string;
  discount_value: number | string;
  min_order_value: number | string | null;
  is_active: boolean;
  expires_at?: string | null;
};

const emptyForm = {
  code: "",
  discount_type: "percentage",
  discount_value: "",
  min_order_value: "",
  is_active: true,
};

function money(value: number | string | null | undefined) {
  if (value == null || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return `₹${amount}`;
}

function discountLabel(row: CouponRow) {
  return row.discount_type === "percentage" ? `${row.discount_value}%` : money(row.discount_value);
}

function AdminCoupons() {
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminCoupons();
      setRows(data.coupons || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load coupons");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await createAdminCoupon({
        code: form.code,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        min_order_value: form.min_order_value.trim() === "" ? null : Number(form.min_order_value),
        is_active: form.is_active,
      });
      toast.success(`${form.code.trim().toUpperCase()} created`);
      setForm(emptyForm);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create coupon");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl">Coupons</h1>
        <p className="mt-1 text-sm text-muted-foreground">Percentage is off the merchandise. Flat amounts and minimums are in rupees.</p>
      </div>

      <form onSubmit={onSubmit} className="grid gap-4 border bg-card p-5 md:grid-cols-2">
        <h2 className="font-serif text-xl md:col-span-2">New coupon</h2>
        <label className="text-xs tracking-wider uppercase">
          Code
          <input
            required
            value={form.code}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
            className="mt-1 h-10 w-full border px-3 text-sm uppercase"
            placeholder="WELCOME10"
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Discount type
          <select
            value={form.discount_type}
            onChange={(event) => setForm({ ...form, discount_type: event.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
          >
            <option value="percentage">Percentage</option>
            <option value="flat">Flat</option>
          </select>
        </label>
        <label className="text-xs tracking-wider uppercase">
          Discount value
          <input
            required
            type="number"
            min="0.01"
            step="0.01"
            value={form.discount_value}
            onChange={(event) => setForm({ ...form, discount_value: event.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
            placeholder={form.discount_type === "percentage" ? "10" : "500"}
          />
        </label>
        <label className="text-xs tracking-wider uppercase">
          Min order value
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.min_order_value}
            onChange={(event) => setForm({ ...form, min_order_value: event.target.value })}
            className="mt-1 h-10 w-full border px-3 text-sm normal-case"
            placeholder="Optional"
          />
        </label>
        <label className="flex items-center gap-2 text-sm normal-case md:col-span-2">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
          />
          Active
        </label>
        <div className="md:col-span-2">
          <Button type="submit" variant="ink" disabled={saving}>
            {saving ? "Saving…" : "Create coupon"}
          </Button>
        </div>
      </form>

      <div className="overflow-x-auto border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-secondary/60 text-xs tracking-wider uppercase">
            <tr>
              <th className="p-3">Code</th>
              <th className="p-3">Type</th>
              <th className="p-3">Value</th>
              <th className="p-3">Min order</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="p-6 text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-muted-foreground">
                  No coupons yet.
                </td>
              </tr>
            )}
            {!loading &&
              rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{row.code}</td>
                  <td className="p-3 capitalize">{row.discount_type}</td>
                  <td className="p-3">{discountLabel(row)}</td>
                  <td className="p-3">{money(row.min_order_value)}</td>
                  <td className="p-3">{row.is_active ? "Active" : "Inactive"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
