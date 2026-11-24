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

  useEffect(() => {
    fetchAdminSettings()
      .then((data) => {
        const s = data.settings as Settings;
        setFreeShip(rupees(s.free_shipping_threshold_paise));
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await saveAdminSettings({
        cod_enabled: false,
        cod_advance_paise: 10000,
        cod_max_order_paise: null,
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
