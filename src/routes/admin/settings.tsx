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
  cod_enabled: boolean;
  cod_advance_paise: number;
  cod_max_order_paise: number | null;
  free_shipping_threshold_paise: number | null;
  cod_terms: string;
  cod_refund_before_ship: boolean;
  cod_refund_on_rto: boolean;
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
  const [enabled, setEnabled] = useState(true);
  const [advance, setAdvance] = useState("100");
  const [maxOrder, setMaxOrder] = useState("");
  const [freeShip, setFreeShip] = useState("");
  const [terms, setTerms] = useState("");
  const [refundBeforeShip, setRefundBeforeShip] = useState(true);
  const [refundOnRto, setRefundOnRto] = useState(false);

  useEffect(() => {
    fetchAdminSettings()
      .then((data) => {
        const s = data.settings as Settings;
        setEnabled(s.cod_enabled);
        setAdvance(rupees(s.cod_advance_paise));
        setMaxOrder(rupees(s.cod_max_order_paise));
        setFreeShip(rupees(s.free_shipping_threshold_paise));
        setTerms(s.cod_terms);
        setRefundBeforeShip(s.cod_refund_before_ship);
        setRefundOnRto(s.cod_refund_on_rto);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    const advancePaise = paiseFromRupees(advance);
    if (advancePaise == null) {
      toast.error("Enter an advance amount");
      return;
    }
    setSaving(true);
    try {
      await saveAdminSettings({
        cod_enabled: enabled,
        cod_advance_paise: advancePaise,
        cod_max_order_paise: paiseFromRupees(maxOrder),
        free_shipping_threshold_paise: paiseFromRupees(freeShip),
        cod_terms: terms,
        cod_refund_before_ship: refundBeforeShip,
        cod_refund_on_rto: refundOnRto,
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
        <p className="mt-1 text-sm text-muted-foreground">Cash on Delivery advance and refund policy</p>
      </div>
      {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {!loading && (
        <div className="space-y-4 border bg-card p-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Cash on Delivery enabled
          </label>
          <label className="block">
            Advance amount (₹)
            <input
              value={advance}
              onChange={(e) => setAdvance(e.target.value)}
              className="mt-1 h-10 w-full border px-3"
            />
          </label>
          <label className="block">
            Maximum order value for COD (₹, blank for no limit)
            <input
              value={maxOrder}
              onChange={(e) => setMaxOrder(e.target.value)}
              className="mt-1 h-10 w-full border px-3"
            />
          </label>
          <label className="block">
            Free shipping threshold (₹, blank uses the server default)
            <input
              value={freeShip}
              onChange={(e) => setFreeShip(e.target.value)}
              className="mt-1 h-10 w-full border px-3"
            />
          </label>
          <label className="block">
            Checkbox wording
            <textarea
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className="mt-1 min-h-24 w-full border px-3 py-2"
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={refundBeforeShip}
              onChange={(e) => setRefundBeforeShip(e.target.checked)}
            />
            Advance is refundable if the order is cancelled before shipping
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={refundOnRto} onChange={(e) => setRefundOnRto(e.target.checked)} />
            Advance is refundable if the customer refuses delivery (RTO)
          </label>
          <Button type="button" variant="ink" disabled={saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save settings"}
          </Button>
        </div>
      )}
    </div>
  );
}
