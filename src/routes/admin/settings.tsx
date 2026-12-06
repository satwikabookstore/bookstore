import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fetchAdminSettings, saveAdminSettings } from "@/lib/admin-api";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({
    meta: [{ title: "Settings — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminSettings,
});

type Settings = {
  free_shipping_threshold_paise: number | null;
  store_name: string; business_contact: string; business_address: string; default_low_stock_threshold: number; abandoned_checkout_after_minutes: number; packaging_expense_paise: number;
};

function rupees(paise: number | null | undefined) {
  if (paise == null) return "";
  return String(paise / 100);
}

function paiseFromRupees(value: string) {
  if (!value.trim()) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

function AdminSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [freeShip, setFreeShip] = useState("");
  const [storeName, setStoreName] = useState(""); const [contact, setContact] = useState(""); const [address, setAddress] = useState(""); const [lowStock, setLowStock] = useState("5"); const [abandoned, setAbandoned] = useState("60"); const [packaging, setPackaging] = useState("");

  useEffect(() => {
    fetchAdminSettings()
      .then((data) => {
        const s = data.settings as Settings;
        setFreeShip(rupees(s.free_shipping_threshold_paise));
        setStoreName(s.store_name || ""); setContact(s.business_contact || ""); setAddress(s.business_address || ""); setLowStock(String(s.default_low_stock_threshold ?? 5)); setAbandoned(String(s.abandoned_checkout_after_minutes ?? 60)); setPackaging(rupees(s.packaging_expense_paise));
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await saveAdminSettings({
        store_name: storeName, business_contact: contact, business_address: address, default_low_stock_threshold: Number(lowStock), abandoned_checkout_after_minutes: Number(abandoned), packaging_expense_paise: paiseFromRupees(packaging),
        free_shipping_threshold_paise: paiseFromRupees(freeShip),
        cod_terms: "Only prepaid online payment is available.",
        cod_refund_before_ship: true,
        cod_refund_on_rto: false,
      });
      toast.success("Settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-serif text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Online payment and shipping configuration</p>
      </div>
      {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {!loading && (
        <div className="space-y-4 border bg-card p-5 text-sm">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <strong className="block">Online payments only</strong>
            <span className="mt-1 block text-xs">Customers pay the complete order total through Razorpay before fulfilment.</span>
          </div>
          <label className="block">
            Store name<input value={storeName} onChange={(e) => setStoreName(e.target.value)} className="mt-1 h-10 w-full border px-3" />
          </label><label className="block">
            Business contact<input value={contact} onChange={(e) => setContact(e.target.value)} className="mt-1 h-10 w-full border px-3" />
          </label><label className="block">
            Business address<textarea value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 min-h-20 w-full border px-3" />
          </label><div className="grid gap-4 sm:grid-cols-2"><label className="block">
            Default low-stock threshold<input type="number" min="0" value={lowStock} onChange={(e) => setLowStock(e.target.value)} className="mt-1 h-10 w-full border px-3" />
          </label><label className="block">
            Abandoned checkout after (minutes)<input type="number" min="5" value={abandoned} onChange={(e) => setAbandoned(e.target.value)} className="mt-1 h-10 w-full border px-3" />
          </label></div><label className="block">
            Packaging expense (₹)<input value={packaging} onChange={(e) => setPackaging(e.target.value)} className="mt-1 h-10 w-full border px-3" />
          </label><label className="block">
            Free shipping threshold (₹, blank uses the server default)
            <input
              value={freeShip}
              onChange={(e) => setFreeShip(e.target.value)}
              className="mt-1 h-10 w-full border px-3"
            />
          </label>
          <Button type="button" variant="ink" disabled={saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save settings"}
          </Button>
        </div>
      )}
    </div>
  );
}
