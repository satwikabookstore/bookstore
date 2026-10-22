import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { PaymentIcons } from "@/components/site/PaymentIcons";
import { useCart } from "@/lib/cart";
import { FALLBACK_RATES, useCurrency } from "@/lib/currency";
import { detectIsIndia, isIndiaCountryName } from "@/lib/india";
import { apiUrl } from "@/lib/api";
import { useCatalog } from "@/lib/catalog";
import { FREE_SHIPPING_USD } from "@/lib/products";
import { formatInrPaise } from "@/lib/cod-copy";
import { hasRazorpayKey, loadRazorpayKey, openRazorpayCheckout } from "@/lib/razorpay-checkout";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Secure checkout — Snacelace" },
      { name: "description", content: "Complete your Snacelace order securely." },
      { property: "og:title", content: "Secure checkout — Snacelace" },
      { property: "og:description", content: "Complete your Snacelace order securely." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Checkout,
});

const schema = z.object({
  email: z.string().trim().email("Enter a valid email").max(255),
  name: z.string().trim().min(1, "Full name is required").max(100),
  address: z.string().trim().min(3, "Address is required").max(200),
  city: z.string().trim().min(1, "City is required").max(80),
  postal: z.string().trim().min(2, "Postal code is required").max(20),
  country: z.string().trim().min(2, "Country is required").max(60),
  phone: z.string().trim().min(10, "Enter a valid phone number").max(15),
  state: z.string().trim().max(80).optional(),
});

type MethodId = "razorpay" | "cod_advance" | "paypal";

type CodCheckout = {
  offered: boolean;
  enabled: boolean;
  advance_paise: number;
  balance_due_paise: number;
  order_total_paise: number;
  terms: string;
  message: string | null;
};

function paiseToUsd(paise: number) {
  return paise / 100 / FALLBACK_RATES.INR;
}

/** Used when the rates API is unreachable. ₹800, or free over the store threshold. */
function worldwideClientQuote(subtotalUsd: number): ShippingQuote {
  const free = subtotalUsd >= FREE_SHIPPING_USD;
  const shippingPaise = free ? 0 : 80000;
  const subtotalPaise = Math.round(subtotalUsd * FALLBACK_RATES.INR * 100);
  const orderTotal = subtotalPaise + shippingPaise;
  return {
    shipping_charge_paise: shippingPaise,
    subtotal_paise: subtotalPaise,
    order_total_paise: orderTotal,
    free_shipping: free,
    courier_name: "Worldwide shipping",
    etd: "5–8 business days",
    estimated_delivery_days: 7,
    prepaid: true,
    cod: orderTotal > 10000,
    charge_known: true,
    delhivery_serviceable: false,
    free_shipping_threshold_paise: Math.round(FREE_SHIPPING_USD * FALLBACK_RATES.INR * 100),
    cod_checkout: {
      offered: orderTotal > 10000,
      enabled: true,
      advance_paise: 10000,
      balance_due_paise: Math.max(0, orderTotal - 10000),
      order_total_paise: orderTotal,
      terms: "I agree the advance is non-refundable if I refuse delivery",
      message: orderTotal > 10000 ? null : "This order is paid in full because it is within the advance.",
    },
  };
}

type ShippingQuote = {
  shipping_charge_paise: number;
  order_total_paise?: number;
  subtotal_paise?: number;
  free_shipping: boolean;
  courier_name?: string;
  etd?: string | null;
  estimated_delivery_days?: number | null;
  free_shipping_threshold_paise?: number;
  prepaid?: boolean;
  cod?: boolean;
  charge_known?: boolean;
  delhivery_serviceable?: boolean;
  serviceable?: boolean;
  error?: string;
  cod_checkout?: CodCheckout;
};

function Checkout() {
  const { lines, subtotalUsd, clear } = useCart();
  const { getProduct, loading: catalogLoading } = useCatalog();
  const { format, currency } = useCurrency();
  const navigate = useNavigate();
  const [isIndia, setIsIndia] = useState(false);
  const [paying, setPaying] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [form, setForm] = useState({
    email: "",
    name: "",
    address: "",
    city: "",
    postal: "",
    state: "",
    country: "",
    phone: "",
  });
  const [method, setMethod] = useState<MethodId>("razorpay");
  const [codTermsAccepted, setCodTermsAccepted] = useState(false);
  const [razorpayReady, setRazorpayReady] = useState(hasRazorpayKey);
  const [couponInput, setCouponInput] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<{ code: string; discount_paise: number } | null>(null);

  useEffect(() => {
    void loadRazorpayKey().then((key) => setRazorpayReady(Boolean(key)));
  }, []);

  const showIndiaCheckout = isIndia || isIndiaCountryName(form.country);

  const shippingUsdFallback = subtotalUsd >= FREE_SHIPPING_USD ? 0 : 8;
  const shippingPaise = showIndiaCheckout
    ? quote?.shipping_charge_paise ?? null
    : Math.round(shippingUsdFallback * FALLBACK_RATES.INR * 100);
  const shippingUsd =
    showIndiaCheckout && shippingPaise != null
      ? shippingPaise / 100 / FALLBACK_RATES.INR
      : shippingUsdFallback;
  const totalUsd = subtotalUsd + shippingUsd;
  const discountPaise = coupon?.discount_paise ?? 0;
  const payablePaise = quote?.order_total_paise != null
    ? Math.max(0, quote.order_total_paise - discountPaise)
    : Math.max(0, Math.round(totalUsd * FALLBACK_RATES.INR * 100) - discountPaise);
  const cartKey = lines.map((line) => `${line.slug}:${line.qty}`).join("|");

  useEffect(() => {
    setCoupon(null);
    setCouponError(null);
  }, [cartKey, quote?.subtotal_paise]);

  useEffect(() => {
    let alive = true;
    detectIsIndia().then((india) => {
      if (!alive) return;
      setIsIndia(india);
      if (india) {
        setForm((f) => ({ ...f, country: f.country || "India" }));
      }
      setMethod("razorpay");
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- geo detect once
  }, []);

  useEffect(() => {
    if (isIndiaCountryName(form.country)) {
      setMethod((current) => (current === "paypal" ? "razorpay" : current));
    }
  }, [form.country]);

  useEffect(() => {
    const indiaAddress = showIndiaCheckout;
    const pin = form.postal.replace(/\D/g, "").slice(0, 6);
    const postalReady = indiaAddress ? pin.length === 6 : form.postal.trim().length >= 2;
    if (!postalReady) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    const t = setTimeout(() => {
      void (async () => {
        setQuoteLoading(true);
        setQuoteError(null);
        try {
          const res = await fetch(apiUrl("/api/shipping/rates"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pincode: indiaAddress ? pin : form.postal.trim(),
              cart: lines.map((l) => ({ productId: l.slug, qty: l.qty })),
              address: { country: form.country, postal: form.postal },
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (data.serviceable === false) {
            setQuote(null);
            setQuoteError(typeof data.error === "string" ? data.error : "Delhivery does not deliver to this PIN code");
            setMethod((current) => (current === "cod_advance" ? "razorpay" : current));
            return;
          }
          if (!res.ok || typeof data.shipping_charge_paise !== "number") {
            setQuote(worldwideClientQuote(subtotalUsd));
            setQuoteError(null);
            setMethod((current) => (current === "cod_advance" ? "razorpay" : current));
            return;
          }
          const next = data as ShippingQuote;
          setQuote(next);
          setQuoteError(null);
          if (!next.cod_checkout?.offered) {
            setMethod((current) => (current === "cod_advance" ? "razorpay" : current));
          }
        } catch {
          if (!cancelled) {
            setQuote(worldwideClientQuote(subtotalUsd));
            setQuoteError(null);
            setMethod((current) => (current === "cod_advance" ? "razorpay" : current));
          }
        } finally {
          if (!cancelled) setQuoteLoading(false);
        }
      })();
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [showIndiaCheckout, form.postal, form.country, lines, subtotalUsd]);

  if (catalogLoading && lines.length > 0) {
    return <div className="py-32 text-center text-muted-foreground">Loading checkout…</div>;
  }

  if (lines.length === 0) {
    return (
      <div className="py-32 text-center">
        <p className="text-muted-foreground">Your bag is empty.</p>
        <Link to="/shop" className="mt-4 inline-block underline">
          Continue shopping
        </Link>
      </div>
    );
  }

  const saveOrder = (
    orderMethod: MethodId,
    status: string,
    number?: string,
    extra?: {
      paymentId?: string | null;
      paymentMode?: string;
      advancePaise?: number;
      balanceDuePaise?: number;
      totalPaise?: number;
      confirmationMessage?: string | null;
    },
  ) => {
    const orderNumber = number ?? `SN-${Date.now().toString().slice(-6)}`;
    const order = {
      number: orderNumber,
      email: form.email,
      phone: form.phone,
      lines,
      subtotalUsd,
      shippingUsd,
      currency: showIndiaCheckout ? "INR" : currency,
      rate: FALLBACK_RATES[showIndiaCheckout ? "INR" : currency],
      method: orderMethod,
      status,
      createdAt: new Date().toISOString(),
      indiaCustomer: showIndiaCheckout,
      paymentId: extra?.paymentId ?? null,
      paymentMode: extra?.paymentMode ?? (orderMethod === "cod_advance" ? "cod_advance" : "prepaid"),
      advancePaise: extra?.advancePaise ?? 0,
      balanceDuePaise: extra?.balanceDuePaise ?? 0,
      totalPaise: extra?.totalPaise ?? null,
      confirmationMessage: extra?.confirmationMessage ?? null,
      trackingHint: true,
    };
    localStorage.setItem(`snacelace-order-${order.number}`, JSON.stringify(order));
    return order.number;
  };

  const validateForm = () => {
    const res = schema.safeParse(form);
    if (!res.success) {
      toast.error(res.error.issues[0]?.message ?? "Please check the form");
      return false;
    }
    if (showIndiaCheckout && form.postal.replace(/\D/g, "").length !== 6) {
      toast.error("Enter a valid 6-digit PIN code");
      return false;
    }
    if (!showIndiaCheckout && form.postal.trim().length < 2) {
      toast.error("Enter a postal code");
      return false;
    }
    if (showIndiaCheckout && quoteError) {
      toast.error(quoteError);
      return false;
    }
    if (showIndiaCheckout && !quote) {
      toast.error("Enter a 6-digit PIN to calculate shipping");
      return false;
    }
    return true;
  };

  const payRazorpay = async (paymentMode: "prepaid" | "cod_advance") => {
    if (!validateForm()) return;
    if (paymentMode === "cod_advance" && !quote?.cod_checkout?.offered) {
      toast.error(quote?.cod_checkout?.message || "COD not available for this pincode");
      return;
    }
    if (paymentMode === "cod_advance" && !codTermsAccepted) {
      toast.error("Confirm the advance terms to use Cash on Delivery");
      return;
    }
    if (paymentMode === "cod_advance" && !form.state.trim()) {
      toast.error("State is required for Cash on Delivery");
      return;
    }
    if (paymentMode === "prepaid" && quote && quote.prepaid === false) {
      toast.error("Prepaid delivery is not available for this pincode");
      return;
    }
    if (!razorpayReady) {
      toast.error("Razorpay key is not set on the live site");
      return;
    }

    setPaying(true);
    try {
      const result = await openRazorpayCheckout({
        cart: lines.map((l) => ({ productId: l.slug, qty: l.qty })),
        customer: {
          name: form.name,
          email: form.email,
          phone: form.phone,
          address: {
            line1: form.address,
            city: form.city,
            postal: form.postal,
            country: form.country,
            ...(form.state ? { state: form.state } : {}),
          },
        },
        paymentMode,
        idempotencyKey: crypto.randomUUID(),
        codTermsAccepted: paymentMode === "cod_advance" && codTermsAccepted,
        couponCode: coupon?.code,
      });

      if (result.status === "cancelled") {
        toast.message("Checkout closed");
        return;
      }
      if (result.status === "failed") {
        toast.error(result.message);
        return;
      }

      const orderNumber = saveOrder(
        result.paymentMode === "cod_advance" ? "cod_advance" : "razorpay",
        "paid_verified",
        result.orderNumber,
        {
          paymentId: result.paymentId,
          paymentMode: result.paymentMode,
          advancePaise: result.advancePaise,
          balanceDuePaise: result.balanceDuePaise,
          totalPaise: result.totalPaise,
          confirmationMessage: result.confirmationMessage,
        },
      );
      clear();
      toast.success("Payment verified");
      navigate({ to: "/order-confirmation", search: { order: orderNumber } });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Razorpay failed";
      const offline = message === "Failed to fetch" || message.includes("NetworkError");
      toast.error(message, offline ? { description: "Is the payments server running on port 5000?" } : undefined);
    } finally {
      setPaying(false);
    }
  };

  const submitOther = (e: React.FormEvent) => {
    e.preventDefault();
    if (method === "razorpay" || method === "cod_advance") {
      void payRazorpay(method === "cod_advance" ? "cod_advance" : "prepaid");
      return;
    }
    if (!validateForm()) return;
    toast.message("PayPal not connected yet");
    const number = saveOrder("paypal", "awaiting_payment_setup");
    clear();
    navigate({ to: "/order-confirmation", search: { order: number } });
  };

  const field = (k: keyof typeof form, label: string, type = "text") => (
    <label className="block text-xs tracking-wider uppercase">
      {label}
      <input
        type={type}
        value={form[k]}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        className="mt-1 h-11 w-full border bg-card px-3 text-sm normal-case tracking-normal"
      />
    </label>
  );

  const shippingLabel = (() => {
    if (!showIndiaCheckout) return shippingUsd === 0 ? "Free" : format(shippingUsd);
    if (quoteLoading) return "Calculating…";
    if (quoteError) return "—";
    if (quote?.free_shipping || shippingPaise === 0) return "Free";
    if (shippingPaise != null) return currency === "INR" ? formatInrPaise(shippingPaise) : format(paiseToUsd(shippingPaise));
    return "Enter PIN";
  })();

  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 md:grid-cols-[1fr_380px]">
      <form onSubmit={submitOther} className="space-y-8">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-4xl">Checkout</h1>
          <span className="flex items-center gap-1 text-xs text-success">
            <Lock className="size-3" /> Secure checkout
          </span>
        </div>

        <section className="space-y-4">
          <h2 className="text-2xl">Contact</h2>
          {field("email", "Email", "email")}
          {field("phone", "Phone (order updates)", "tel")}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <h2 className="text-2xl sm:col-span-2">Shipping address</h2>
          <div className="sm:col-span-2">{field("name", "Full name")}</div>
          <div className="sm:col-span-2">{field("address", "Address")}</div>
          {field("city", "City")}
          {field("state", "State")}
          {field("postal", "Postal / PIN code")}
          <div className="sm:col-span-2">{field("country", "Country")}</div>
          <div className="sm:col-span-2 border bg-card p-4 text-sm">
            <p className="text-xs tracking-wider uppercase text-muted-foreground">Delivery estimate</p>
            {quoteLoading && <p className="mt-2 text-muted-foreground">Checking delivery…</p>}
            {quoteError && <p className="mt-2 text-destructive">{quoteError}</p>}
            {quote && !quoteError && (
              <div className="mt-2 space-y-1">
                <p>
                  {quote.delhivery_serviceable ? quote.courier_name || "Delhivery" : "We ship worldwide."}
                  {quote.prepaid ? " · Prepaid" : ""}
                  {quote.cod ? " · COD available" : ""}
                </p>
                {quote.etd ? <p>Estimated delivery: {quote.etd}</p> : null}
                <p className="text-muted-foreground">
                  Shipping:{" "}
                  {quote.free_shipping
                    ? "Free"
                    : quote.charge_known
                      ? currency === "INR"
                        ? formatInrPaise(quote.shipping_charge_paise)
                        : format(paiseToUsd(quote.shipping_charge_paise))
                      : "Shipping charge will be confirmed at payment"}
                  {quote.free_shipping_threshold_paise
                    ? ` (free over ${
                        currency === "INR"
                          ? formatInrPaise(quote.free_shipping_threshold_paise)
                          : format(paiseToUsd(quote.free_shipping_threshold_paise))
                      })`
                    : ""}
                </p>
              </div>
            )}
            {!quote && !quoteLoading && !quoteError && (
              <p className="mt-2 text-muted-foreground">
                {showIndiaCheckout ? "Enter a 6-digit PIN to see rates." : "Enter a postal code to see shipping."}
              </p>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl">Payment</h2>

          {method !== "paypal" ? (
            <IndiaPayment
              method={method}
              setMethod={setMethod}
              quote={quote}
              quoteError={quoteError}
              paying={paying}
              payablePaise={payablePaise}
              codTermsAccepted={codTermsAccepted}
              setCodTermsAccepted={setCodTermsAccepted}
              razorpayReady={razorpayReady}
              onPay={(mode) => {
                setMethod(mode);
                void payRazorpay(mode);
              }}
            />
          ) : (
            <>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 border p-4 transition-colors",
                  method === "paypal" ? "border-foreground bg-accent/30" : "hover:border-foreground/40",
                )}
              >
                <input
                  type="radio"
                  name="method"
                  checked={method === "paypal"}
                  onChange={() => setMethod("paypal")}
                  className="mt-1 accent-primary"
                />
                <span>
                  <span className="text-sm font-medium">PayPal</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    PayPal balance or linked cards
                  </span>
                </span>
              </label>
              <Button variant="gold" size="lg" type="submit" className="w-full" disabled={paying}>
                Pay with PayPal · {format(totalUsd)}
              </Button>
            </>
          )}
        </section>

        <PaymentIcons />
      </form>

      <aside className="h-fit space-y-4 bg-secondary p-6">
        <h2 className="text-2xl">Order summary</h2>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const code = couponInput.trim();
            if (!code) {
              setCoupon(null);
              setCouponError("Enter a coupon code");
              return;
            }
            const cartSubtotal = quote?.subtotal_paise ?? Math.round(subtotalUsd * FALLBACK_RATES.INR * 100);
            setCouponBusy(true);
            setCouponError(null);
            void fetch(apiUrl("/api/coupons/validate"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ code, cartSubtotal }),
            })
              .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok || typeof data.discount_paise !== "number") {
                  setCoupon(null);
                  setCouponError(typeof data.error === "string" ? data.error : "Invalid coupon code");
                  return;
                }
                setCoupon({ code: String(data.code || code).toUpperCase(), discount_paise: data.discount_paise });
                setCouponError(null);
              })
              .catch(() => {
                setCoupon(null);
                setCouponError("Could not check that coupon");
              })
              .finally(() => setCouponBusy(false));
          }}
        >
          <div className="flex gap-2">
            <input
              value={couponInput}
              onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
              placeholder="Coupon code"
              maxLength={40}
              autoComplete="off"
              className="h-11 min-w-0 flex-1 border bg-card px-3 text-sm uppercase"
            />
            <Button type="submit" variant="ink" disabled={couponBusy}>
              {couponBusy ? "Checking…" : "Apply"}
            </Button>
          </div>
          {coupon && <p className="text-sm text-success">{coupon.code} applied</p>}
          {couponError && <p className="text-sm text-destructive">{couponError}</p>}
        </form>
        {lines.map((l) => {
          const p = getProduct(l.slug);
          if (!p) return null;
          return (
            <div key={l.id} className="flex gap-3 text-sm">
              <img src={p.images[0]} alt="" className="size-14 object-cover" width={56} height={56} />
              <div className="flex-1">
                <p>
                  {p.name} × {l.qty}
                </p>
                <p className="text-xs text-muted-foreground capitalize">
                  {l.finish} · {l.length}
                </p>
              </div>
              <p>{format(p.priceUsd * l.qty)}</p>
            </div>
          );
        })}
        <div className="space-y-1 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>
              {showIndiaCheckout && quote?.subtotal_paise != null && currency === "INR"
                ? formatInrPaise(quote.subtotal_paise)
                : format(subtotalUsd)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Shipping</span>
            <span>{shippingLabel}</span>
          </div>
          {coupon && (
            <div className="flex justify-between text-success">
              <span>Discount ({coupon.code})</span>
              <span>
                −{currency === "INR" ? formatInrPaise(coupon.discount_paise) : format(paiseToUsd(coupon.discount_paise))}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-2 font-serif text-xl">
            <span>Total</span>
            <span>
              {showIndiaCheckout && quote?.order_total_paise != null && currency === "INR"
                ? formatInrPaise(payablePaise)
                : coupon
                  ? format(paiseToUsd(payablePaise))
                  : format(totalUsd)}
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}

function IndiaPayment({
  method,
  setMethod,
  quote,
  quoteError,
  paying,
  payablePaise,
  codTermsAccepted,
  setCodTermsAccepted,
  razorpayReady,
  onPay,
}: {
  method: MethodId;
  setMethod: (method: MethodId) => void;
  quote: ShippingQuote | null;
  quoteError: string | null;
  paying: boolean;
  payablePaise: number;
  codTermsAccepted: boolean;
  setCodTermsAccepted: (value: boolean) => void;
  razorpayReady: boolean;
  onPay: (mode: "prepaid" | "cod_advance") => void;
}) {
  const { format, currency } = useCurrency();
  const showMoney = (paise: number) => (currency === "INR" ? formatInrPaise(paise) : format(paiseToUsd(paise)));
  const offer = quote?.cod_checkout;
  const codOffered = Boolean(offer?.offered) && payablePaise > (offer?.advance_paise ?? 10000);
  const prepaidReady = Boolean(quote) && quote?.prepaid !== false && !quoteError;
  const fullLabel = showMoney(payablePaise);
  const advanceLabel = offer ? showMoney(offer.advance_paise) : showMoney(10000);
  const balancePaise = Math.max(0, payablePaise - (offer?.advance_paise ?? 10000));

  return (
    <div className="space-y-3">
      <label
        className={cn(
          "flex cursor-pointer items-start gap-3 border p-4",
          method === "razorpay" ? "border-foreground bg-accent/30" : "hover:border-foreground/40",
        )}
      >
        <input
          type="radio"
          name="india-method"
          className="mt-1 accent-primary"
          checked={method === "razorpay"}
          onChange={() => setMethod("razorpay")}
        />
        <span>
          <span className="text-sm font-medium">Pay full now (Razorpay)</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            Card, UPI, or netbanking for {fullLabel}.
          </span>
        </span>
      </label>

      <label
        className={cn(
          "flex items-start gap-3 border p-4",
          codOffered ? "cursor-pointer" : "cursor-not-allowed opacity-70",
          method === "cod_advance" ? "border-foreground bg-accent/30" : "hover:border-foreground/40",
        )}
      >
        <input
          type="radio"
          name="india-method"
          className="mt-1 accent-primary"
          checked={method === "cod_advance"}
          disabled={!codOffered}
          onChange={() => setMethod("cod_advance")}
        />
        <span>
          <span className="text-sm font-medium">Cash on Delivery (pay {advanceLabel} now, rest on delivery)</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {codOffered
              ? `Pay ${advanceLabel} now. The courier collects ${showMoney(balancePaise)}.`
              : offer?.message || quoteError || "Enter a 6-digit PIN to see if Cash on Delivery is available."}
          </span>
        </span>
      </label>

      {method === "cod_advance" && codOffered && offer && (
        <div className="space-y-3 border bg-card p-4 text-sm">
          <div className="flex justify-between">
            <span>Order total</span>
            <span>{showMoney(payablePaise)}</span>
          </div>
          <div className="flex justify-between">
            <span>Pay now</span>
            <span>{showMoney(offer.advance_paise)}</span>
          </div>
          <div className="flex justify-between font-medium">
            <span>Pay on delivery</span>
            <span>{showMoney(balancePaise)}</span>
          </div>
          <label className="flex items-start gap-2 text-xs normal-case tracking-normal">
            <input
              type="checkbox"
              className="mt-0.5 accent-primary"
              checked={codTermsAccepted}
              onChange={(e) => setCodTermsAccepted(e.target.checked)}
            />
            <span>{offer.terms}</span>
          </label>
        </div>
      )}

      <Button
        type="button"
        variant="gold"
        size="lg"
        className="w-full"
        disabled={paying || !razorpayReady || (method === "cod_advance" ? !codOffered : !prepaidReady)}
        onClick={() => onPay(method === "cod_advance" ? "cod_advance" : "prepaid")}
      >
        {paying
          ? "Opening Razorpay…"
          : method === "cod_advance"
            ? `Pay ${advanceLabel} now`
            : `Pay ${fullLabel} with Razorpay`}
      </Button>
      {!razorpayReady && <p className="text-xs text-destructive">Razorpay key is not set on the live site</p>}
    </div>
  );
}
