import { apiUrl } from "./lib/api.js";

async function request(path, options = {}) {
  const res = await fetch(apiUrl(path), {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function fetchProducts() {
  return request("/api/products");
}

export function createRazorpayOrder(body) {
  return request("/api/razorpay/order", { method: "POST", body: JSON.stringify(body) });
}

export function verifyRazorpayPayment(body) {
  return request("/api/razorpay/verify", { method: "POST", body: JSON.stringify(body) });
}

export function createPayPalOrder(body) {
  return request("/api/paypal/order", { method: "POST", body: JSON.stringify(body) });
}

export function capturePayPalOrder(orderId) {
  return request(`/api/paypal/capture/${encodeURIComponent(orderId)}`, { method: "POST", body: "{}" });
}
