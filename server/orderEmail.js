/**
 * Order confirmation email over SMTP (Zoho Mail).
 * Used by both the Express API and the Vercel worker layer.
 * Credentials come only from the server environment.
 */
import nodemailer from "nodemailer";

const STORE_NAME = "Satwika Book Store";
const STORE_EMAIL = "satwikabookstore@gmail.com";
const STORE_PHONE = "+91 75077 44923";

function env(name) {
  return String(process.env[name] || "").trim();
}

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
  );
}

function rupees(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function smtpTransportOptions() {
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS");
  if (!user || !pass) return null;
  const port = Number(env("SMTP_PORT")) || 465;
  return {
    host: env("SMTP_HOST") || "smtppro.zoho.in",
    port,
    secure: port === 465,
    auth: { user, pass },
    // A slow mail server must not hold up the payment response for long.
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  };
}

/**
 * @param {{ orderNumber?: string|null, name?: string, totalPaise?: number,
 *   items?: Array<{ name_snapshot?: string, name?: string, price_paise_snapshot?: number,
 *   price_paise?: number, quantity?: number, qty?: number }>,
 *   address?: Record<string, unknown>|null }} order
 */
export function buildOrderEmail(order) {
  const number = order.orderNumber || "";
  const name = String(order.name || "").trim() || "Customer";
  const items = (order.items || []).map((item) => {
    const qty = Number(item.quantity ?? item.qty) || 1;
    const price = Number(item.price_paise_snapshot ?? item.price_paise) || 0;
    return { label: String(item.name_snapshot || item.name || "Book"), qty, amount: rupees(price * qty) };
  });
  const address = order.address || {};
  const addressLine = ["line1", "line2", "city", "state", "postal", "country"]
    .map((key) => String(address[key] || "").trim())
    .filter(Boolean)
    .join(", ");
  const siteUrl = env("SITE_URL").replace(/\/$/, "");
  const trackText = siteUrl
    ? `Track your order at ${siteUrl}/track with your order number and phone number.`
    : "You can track your order on our website with your order number and phone number.";
  const contact = `Questions? Write to ${STORE_EMAIL} or call ${STORE_PHONE}.`;
  const subject = `Order confirmed${number ? ` - ${number}` : ""} | ${STORE_NAME}`;

  const text = [
    `Hello ${name},`,
    "",
    `Thank you for your order. We have received your payment.`,
    number && `Order number: ${number}`,
    "",
    ...items.map((item) => `${item.label} x ${item.qty} - ${item.amount}`),
    `Total paid: ${rupees(order.totalPaise)}`,
    addressLine && `\nDelivery address: ${addressLine}`,
    "",
    trackText,
    contact,
    "",
    STORE_NAME,
  ]
    .filter((line) => typeof line === "string")
    .join("\n");

  const rows = items
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escapeHtml(item.label)} &times; ${item.qty}</td>` +
        `<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${item.amount}</td></tr>`,
    )
    .join("");

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1714;line-height:1.5">
<h2 style="margin-bottom:4px">${STORE_NAME}</h2>
<p>Hello ${escapeHtml(name)},</p>
<p>Thank you for your order. We have received your payment.</p>
${number ? `<p>Order number: <strong>${escapeHtml(number)}</strong></p>` : ""}
<table style="width:100%;border-collapse:collapse">${rows}
<tr><td style="padding:10px 0"><strong>Total paid</strong></td><td style="padding:10px 0;text-align:right"><strong>${rupees(order.totalPaise)}</strong></td></tr></table>
${addressLine ? `<p>Delivery address: ${escapeHtml(addressLine)}</p>` : ""}
<p>${escapeHtml(trackText)}</p>
<p style="color:#6b6560;font-size:13px">${escapeHtml(contact)}</p>
</div>`;

  return { subject, text, html };
}

/**
 * Send the confirmation to the address the customer typed at checkout.
 * Never throws: a mail problem must not turn a successful payment into an error.
 */
export async function sendOrderConfirmation(order) {
  try {
    const to = String(order?.email || "").trim();
    if (!to) {
      console.error("[order-email] skipped: order has no email address");
      return false;
    }
    const options = smtpTransportOptions();
    if (!options) {
      console.error("[order-email] skipped: SMTP_USER or SMTP_PASS is not set");
      return false;
    }
    const message = buildOrderEmail(order);
    await nodemailer.createTransport(options).sendMail({
      from: { name: STORE_NAME, address: env("SMTP_FROM") || options.auth.user },
      // Object form keeps a crafted value from expanding into several recipients.
      to: { name: "", address: to },
      replyTo: env("SMTP_REPLY_TO") || STORE_EMAIL,
      ...message,
    });
    return true;
  } catch (error) {
    console.error("[order-email] send failed", error instanceof Error ? error.message : error);
    return false;
  }
}
