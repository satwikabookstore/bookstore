/**
 * Google Pay for Indian customers = UPI via Google Pay (no card entry).
 * Uses Google Tez Payment Request API on supported Android Chrome, with UPI deep-link fallback.
 *
 * Set your merchant UPI ID in .env:
 *   VITE_GPAY_UPI_ID=9631727009@okbizaxis
 *
 * Do not put personal names on the website UI. UPI apps may still show
 * the name registered on the UPI account inside Google Pay / PhonePe.
 */

export type GPayUpiParams = {
  amountInr: number;
  orderNumber: string;
  note?: string;
};

function merchantVpa() {
  return (import.meta.env.VITE_GPAY_UPI_ID as string | undefined)?.trim() || "";
}

/** Generic label for UPI protocol only — never shown on our website. */
function payeeLabelForUpiProtocol() {
  return (import.meta.env.VITE_GPAY_MERCHANT_NAME as string | undefined)?.trim() || "Store";
}

export function hasGooglePayMerchantConfigured() {
  return merchantVpa().includes("@");
}

export function buildUpiPayUrl(params: GPayUpiParams) {
  const pa = merchantVpa();
  const am = params.amountInr.toFixed(2);
  const tn = encodeURIComponent(params.note ?? `Order ${params.orderNumber}`);
  const pn = encodeURIComponent(payeeLabelForUpiProtocol());
  const tr = encodeURIComponent(params.orderNumber);
  const qs = `pa=${encodeURIComponent(pa)}&pn=${pn}&am=${am}&cu=INR&tn=${tn}&tr=${tr}`;
  return {
    /** Opens Google Pay preferentially on many Android devices */
    gpay: `gpay://upi/pay?${qs}`,
    tez: `tez://upi/pay?${qs}`,
    /** Generic UPI chooser (GPay / PhonePe / Paytm / BHIM) */
    upi: `upi://pay?${qs}`,
  };
}

/**
 * Prefer native Google Pay (Tez) Payment Request sheet — customer pays from GPay/UPI balance, no card form.
 * Falls back to opening Google Pay / UPI app via deep link.
 */
export async function payWithGooglePayUpi(params: GPayUpiParams): Promise<"completed" | "opened_app" | "cancelled" | "unconfigured"> {
  if (!hasGooglePayMerchantConfigured()) return "unconfigured";

  const amount = params.amountInr.toFixed(2);
  const urls = buildUpiPayUrl(params);

  // Google Pay India (Tez) via Payment Request API — Android Chrome / supported browsers
  if (typeof window !== "undefined" && "PaymentRequest" in window) {
    try {
      const request = new PaymentRequest(
        [
          {
            supportedMethods: "https://tez.google.com/pay",
            data: {
              pa: merchantVpa(),
              pn: payeeLabelForUpiProtocol(),
              tr: params.orderNumber,
              tn: params.note ?? `Order ${params.orderNumber}`,
              mc: (import.meta.env.VITE_GPAY_MCC as string | undefined) || "5944",
              gstIn: (import.meta.env.VITE_GPAY_GSTIN as string | undefined) || undefined,
            },
          },
        ],
        {
          total: {
            label: "Order",
            amount: { currency: "INR", value: amount },
          },
        },
      );

      const canPay = await request.canMakePayment();
      if (canPay) {
        const result = await request.show();
        await result.complete("success");
        return "completed";
      }
    } catch (err) {
      // User cancelled or browser unsupported — try deep link next
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
    }
  }

  // Deep-link: open Google Pay app directly (UPI ID payment, no card typing)
  const isAndroid = /Android/i.test(navigator.userAgent);
  const href = isAndroid ? urls.gpay : urls.upi;
  window.location.href = href;
  return "opened_app";
}
