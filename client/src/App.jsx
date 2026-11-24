import { useEffect, useMemo, useState } from "react";
import { PayPalButtons } from "@paypal/react-paypal-js";
import {
  capturePayPalOrder,
  createPayPalOrder,
  createRazorpayOrder,
  fetchProducts,
  verifyRazorpayPayment,
} from "./api.js";

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Razorpay checkout.js"));
    document.body.appendChild(script);
  });
}

export default function App() {
  const [products, setProducts] = useState([]);
  const [qty, setQty] = useState({});
  const [gateway, setGateway] = useState("razorpay");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    fetchProducts()
      .then((data) => {
        setProducts(data.products || []);
        const initial = {};
        for (const p of data.products || []) initial[p.id] = p.id === "snakelace" ? 1 : 0;
        setQty(initial);
      })
      .catch((err) => setMessage({ type: "err", text: err.message }))
      .finally(() => setLoading(false));
  }, []);

  const cart = useMemo(
    () =>
      products
        .filter((p) => (qty[p.id] || 0) > 0)
        .map((p) => ({ productId: p.id, qty: qty[p.id], product: p })),
    [products, qty],
  );

  const totals = useMemo(() => {
    let inrPaise = 0;
    let usdCents = 0;
    for (const line of cart) {
      inrPaise += line.product.amountInrPaise * line.qty;
      usdCents += Math.round(parseFloat(line.product.amountUsd) * 100) * line.qty;
    }
    return {
      inrPaise,
      inrLabel: `₹${(inrPaise / 100).toFixed(2)}`,
      usdLabel: `$${(usdCents / 100).toFixed(2)}`,
      body: { cart: cart.map(({ productId, qty: q }) => ({ productId, qty: q })) },
    };
  }, [cart]);

  const setLineQty = (id, next) => {
    setQty((prev) => ({ ...prev, [id]: Math.max(0, Math.min(10, next)) }));
  };

  const payRazorpay = async () => {
    setMessage(null);
    if (totals.body.cart.length === 0) {
      setMessage({ type: "err", text: "Add at least one item." });
      return;
    }
    const key = import.meta.env.VITE_RAZORPAY_KEY_ID;
    if (!key) {
      setMessage({ type: "err", text: "Missing VITE_RAZORPAY_KEY_ID in client/.env" });
      return;
    }

    setBusy(true);
    try {
      await loadRazorpayScript();
      const order = await createRazorpayOrder(totals.body);

      const rzp = new window.Razorpay({
        key,
        amount: order.amount,
        currency: order.currency,
        name: "Satwika Book Store",
        description: "Test checkout (sandbox)",
        order_id: order.id,
        handler: async (response) => {
          try {
            const result = await verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (result.ok) {
              setMessage({
                type: "ok",
                text: `Razorpay payment verified. Payment ID: ${response.razorpay_payment_id}`,
              });
            } else {
              setMessage({ type: "err", text: "Signature verification failed." });
            }
          } catch (err) {
            setMessage({ type: "err", text: err.message });
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setMessage({ type: "info", text: "Checkout closed before payment completed." });
          },
        },
        theme: { color: "#1a1714" },
      });

      rzp.on("payment.failed", (resp) => {
        setBusy(false);
        setMessage({
          type: "err",
          text: resp.error?.description || "Razorpay payment failed",
        });
      });

      rzp.open();
    } catch (err) {
      setBusy(false);
      setMessage({ type: "err", text: err.message });
    }
  };

  if (loading) {
    return (
      <main>
        <p className="sub">Loading products…</p>
      </main>
    );
  }

  return (
    <main>
      <span className="badge">Test / Sandbox only</span>
      <h1>Checkout</h1>
      <p className="sub">Razorpay (INR) · PayPal (USD). Amounts are calculated on the server.</p>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Cart</h2>
        {products.map((p) => (
          <div className="row" key={p.id}>
            <div>
              <strong>{p.name}</strong>
              <div style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                ₹{(p.amountInrPaise / 100).toFixed(2)} · ${p.amountUsd}
              </div>
            </div>
            <div className="qty">
              <button type="button" onClick={() => setLineQty(p.id, (qty[p.id] || 0) - 1)}>
                −
              </button>
              <span>{qty[p.id] || 0}</span>
              <button type="button" onClick={() => setLineQty(p.id, (qty[p.id] || 0) + 1)}>
                +
              </button>
            </div>
          </div>
        ))}
        <div className="total">
          Razorpay: {totals.inrLabel} · PayPal: {totals.usdLabel}
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Payment method</h2>
        <div className="gateways">
          <label className={`gateway ${gateway === "razorpay" ? "active" : ""}`}>
            <input
              type="radio"
              name="gateway"
              checked={gateway === "razorpay"}
              onChange={() => setGateway("razorpay")}
            />
            <span>
              <strong>Razorpay</strong>
              <small>INR · UPI / cards / netbanking (test mode)</small>
            </span>
          </label>
          <label className={`gateway ${gateway === "paypal" ? "active" : ""}`}>
            <input
              type="radio"
              name="gateway"
              checked={gateway === "paypal"}
              onChange={() => setGateway("paypal")}
            />
            <span>
              <strong>PayPal</strong>
              <small>USD · Sandbox buyer account</small>
            </span>
          </label>
        </div>

        {gateway === "razorpay" && (
          <button className="primary" type="button" disabled={busy || cart.length === 0} onClick={payRazorpay}>
            {busy ? "Opening Razorpay…" : `Pay ${totals.inrLabel} with Razorpay`}
          </button>
        )}

        {gateway === "paypal" && (
          <div className="paypal-wrap">
            {cart.length === 0 ? (
              <p className="sub">Add items to enable PayPal.</p>
            ) : (
              <PayPalButtons
                style={{ layout: "vertical", color: "black", shape: "rect", label: "paypal" }}
                disabled={busy}
                forceReRender={[totals.usdLabel, JSON.stringify(totals.body)]}
                createOrder={async () => {
                  setMessage(null);
                  setBusy(true);
                  try {
                    const order = await createPayPalOrder(totals.body);
                    return order.id;
                  } catch (err) {
                    setMessage({ type: "err", text: err.message });
                    setBusy(false);
                    throw err;
                  }
                }}
                onApprove={async (data) => {
                  try {
                    const result = await capturePayPalOrder(data.orderID);
                    if (result.ok && result.status === "COMPLETED") {
                      setMessage({
                        type: "ok",
                        text: `PayPal payment completed. Order ${data.orderID}`,
                      });
                    } else {
                      setMessage({ type: "err", text: `PayPal status: ${result.status}` });
                    }
                  } catch (err) {
                    setMessage({ type: "err", text: err.message });
                  } finally {
                    setBusy(false);
                  }
                }}
                onCancel={() => {
                  setBusy(false);
                  setMessage({ type: "info", text: "PayPal checkout cancelled." });
                }}
                onError={(err) => {
                  setBusy(false);
                  setMessage({ type: "err", text: err?.message || "PayPal error" });
                }}
              />
            )}
          </div>
        )}
      </section>

      {message && <div className={`msg ${message.type}`}>{message.text}</div>}
    </main>
  );
}
