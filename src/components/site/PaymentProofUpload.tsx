import { Loader2, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { normalizeUtr, readUtrFromScreenshot, verifyAndClaimUtr } from "@/lib/payment-verify";

type Props = {
  orderNumber: string;
  onVerified: (utr: string) => void;
};

export function PaymentProofUpload({ orderNumber, onVerified }: Props) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [manualUtr, setManualUtr] = useState("");

  const onFile = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image screenshot");
      return;
    }
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      const result = await readUtrFromScreenshot(file);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`Payment verified · UTR ${result.utr}`);
      onVerified(result.utr);
    } finally {
      setBusy(false);
    }
  };

  const submitManual = () => {
    const utr = normalizeUtr(manualUtr);
    const result = verifyAndClaimUtr(utr);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(`Payment verified · UTR ${result.utr}`);
    onVerified(result.utr);
  };

  return (
    <div className="mt-10 space-y-4 border border-primary/30 bg-accent/30 p-5 text-left">
      <div>
        <p className="text-sm font-medium">Verify Google Pay payment</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Order <strong className="text-foreground">{orderNumber}</strong> — upload your GPay success screenshot.
          We’ll read the UTR and reject it if that UTR was already used.
        </p>
      </div>

      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed bg-card px-4 py-8 text-center transition-colors hover:border-foreground/40">
        {busy ? (
          <Loader2 className="size-6 animate-spin text-primary" />
        ) : (
          <Upload className="size-6 text-primary" strokeWidth={1.4} />
        )}
        <span className="text-sm">{busy ? "Reading screenshot…" : "Upload payment screenshot"}</span>
        <span className="text-xs text-muted-foreground">PNG or JPG · clear UTR visible</span>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy}
          onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
        />
      </label>

      {preview && (
        <img src={preview} alt="Payment screenshot preview" className="mx-auto max-h-48 border object-contain" />
      )}

      <div className="space-y-2">
        <p className="text-xs tracking-wider text-muted-foreground uppercase">Or enter UTR manually</p>
        <div className="flex gap-2">
          <input
            value={manualUtr}
            onChange={(e) => setManualUtr(e.target.value)}
            placeholder="e.g. 12-digit UTR"
            className="h-11 flex-1 border bg-card px-3 font-mono text-sm"
            disabled={busy}
          />
          <Button type="button" variant="ink" disabled={busy || manualUtr.trim().length < 10} onClick={submitManual}>
            Verify
          </Button>
        </div>
      </div>
    </div>
  );
}
