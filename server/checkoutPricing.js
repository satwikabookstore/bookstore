import { codSplit, describeCodOffer } from "./codPricing.js";
import { evaluateCoupon } from "./coupons.js";
import { computeCartFromDb } from "./productStore.js";
import { getSettings } from "./settingsStore.js";
import { quoteShipping, worldwideQuote } from "./shippingService.js";
import { freeShippingThresholdPaise } from "./delhivery.js";

function isIndiaCountry(country) {
  const c = String(country || "").trim().toLowerCase();
  return c === "india" || c === "in" || c === "bharat" || c === "";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertIndianContact(customer = {}, address = {}, { requireState = false } = {}) {
  const name = String(customer.name || "").trim();
  const email = String(customer.email || "").trim();
  const digits = String(customer.phone || "").replace(/\D/g, "");
  const phone = digits.length > 10 ? digits.slice(-10) : digits;
  const line1 = String(address.line1 || address.address || "").trim();
  const city = String(address.city || "").trim();
  const state = String(address.state || "").trim();
  const pin = String(address.postal || address.pincode || "").replace(/\D/g, "").slice(0, 6);

  if (!name || name.length > 100) {
    throw Object.assign(new Error("Full name is required"), { status: 400 });
  }
  if (!EMAIL.test(email) || email.length > 255) {
    throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    throw Object.assign(new Error("A valid 10-digit Indian phone number is required"), { status: 400 });
  }
  if (line1.length < 3 || line1.length > 200) {
    throw Object.assign(new Error("Address is required"), { status: 400 });
  }
  if (!city || city.length > 80) {
    throw Object.assign(new Error("City is required"), { status: 400 });
  }
  if (pin.length !== 6) {
    throw Object.assign(new Error("Enter a valid 6-digit PIN code"), { status: 400 });
  }
  if (requireState && !state) {
    throw Object.assign(new Error("State is required for Cash on Delivery"), { status: 400 });
  }

  return {
    name,
    email,
    phone,
    address: {
      ...address,
      line1,
      city,
      state,
      postal: pin,
      country: "India",
    },
  };
}

async function pricedCart(body) {
  const totals = await computeCartFromDb(body);
  const settings = await getSettings();
  const country = body.address?.country || body.country || "";
  const postal = String(body.pincode || body.address?.postal || body.customer?.postal || "");
  const pin = postal.replace(/\D/g, "").slice(0, 6);
  const india = isIndiaCountry(country);

  let quote;
  if (india && pin.length === 6) {
    quote = await quoteShipping({
      pincode: pin,
      weightGrams: totals.weightGrams,
      cartSubtotalPaise: totals.amountInrPaise,
    });
  } else if (!india && postal.trim().length >= 2) {
    const threshold = settings.free_shipping_threshold_paise ?? freeShippingThresholdPaise();
    quote = worldwideQuote({
      cartSubtotalPaise: totals.amountInrPaise,
      weightGrams: totals.weightGrams,
      threshold,
    });
  } else {
    throw Object.assign(
      new Error(india ? "Enter a valid 6-digit PIN code" : "Enter a postal code"),
      { status: 400 },
    );
  }

  const shippingChargePaise = quote.free_shipping ? 0 : Math.max(0, Math.round(quote.shipping_charge_paise || 0));
  const orderTotalPaise = totals.amountInrPaise + shippingChargePaise;
  return { totals, quote, settings, shippingChargePaise, orderTotalPaise, pin, india };
}

/** Server-priced preview for checkout. Does not create an order. */
export async function previewIndiaCheckout(body) {
  const priced = await pricedCart(body || {});
  const offer = describeCodOffer({
    orderTotalPaise: priced.orderTotalPaise,
    advancePaise: priced.settings.cod_advance_paise,
    enabled: priced.settings.cod_enabled,
    maxOrderPaise: priced.settings.cod_max_order_paise,
    pinSupportsCod: true,
    terms: priced.settings.cod_terms,
  });
  return {
    ...priced.quote,
    subtotal_paise: priced.totals.amountInrPaise,
    shipping_charge_paise: priced.shippingChargePaise,
    order_total_paise: priced.orderTotalPaise,
    cod_checkout: offer,
  };
}

/**
 * Price an India checkout from the database and settings.
 * Client amounts, including shippingChargePaise, are ignored.
 */
function assertWorldwideContact(customer = {}, address = {}) {
  const name = String(customer.name || "").trim();
  const email = String(customer.email || "").trim();
  const phone = String(customer.phone || "").replace(/\D/g, "");
  const line1 = String(address.line1 || address.address || "").trim();
  const city = String(address.city || "").trim();
  const postal = String(address.postal || address.pincode || "").trim();
  const country = String(address.country || "").trim();
  if (!name || name.length > 100) throw Object.assign(new Error("Full name is required"), { status: 400 });
  if (!EMAIL.test(email) || email.length > 255) throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  if (phone.length < 7 || phone.length > 15) {
    throw Object.assign(new Error("Enter a valid phone number"), { status: 400 });
  }
  if (line1.length < 3 || line1.length > 200) throw Object.assign(new Error("Address is required"), { status: 400 });
  if (!city || city.length > 80) throw Object.assign(new Error("City is required"), { status: 400 });
  if (postal.length < 2 || postal.length > 12) throw Object.assign(new Error("Enter a postal code"), { status: 400 });
  if (country.length < 2) throw Object.assign(new Error("Country is required"), { status: 400 });
  return {
    name,
    email,
    phone,
    address: { ...address, line1, city, state: String(address.state || "").trim(), postal, country },
  };
}

export async function prepareIndiaCheckout(body, requestedMode) {
  const mode = requestedMode === "cod_advance" ? "cod_advance" : "prepaid";
  const country = body?.address?.country || "";
  const contact = isIndiaCountry(country)
    ? assertIndianContact(body?.customer || {}, body?.address || {}, { requireState: mode === "cod_advance" })
    : assertWorldwideContact(body?.customer || {}, body?.address || {});
  const priced = await pricedCart({ ...body, address: contact.address, pincode: contact.address.postal });
  const requestedCode = String(body?.coupon_code || "").trim();
  let discountPaise = 0;
  let couponCode = "";
  if (requestedCode) {
    const coupon = await evaluateCoupon(requestedCode, priced.totals.amountInrPaise);
    if (!coupon.ok) throw Object.assign(new Error(coupon.error), { status: coupon.status || 400 });
    discountPaise = coupon.discount_paise;
    couponCode = coupon.code;
  }
  const orderTotalPaise = Math.max(0, priced.orderTotalPaise - discountPaise);
  const split = codSplit({
    orderTotalPaise,
    advancePaise: priced.settings.cod_advance_paise,
    enabled: priced.settings.cod_enabled,
    maxOrderPaise: priced.settings.cod_max_order_paise,
    pinSupportsCod: true,
    requestedMode: mode,
  });
  if (split.error) {
    throw Object.assign(new Error(split.error), { status: split.status || 400 });
  }
  if (split.payment_mode === "cod_advance" && body?.cod_terms_accepted !== true) {
    throw Object.assign(new Error("Confirm the advance terms to use Cash on Delivery"), { status: 400 });
  }
  if (split.payment_mode === "prepaid" && !priced.quote.prepaid) {
    throw Object.assign(new Error("Delhivery does not deliver prepaid shipments to this pincode."), { status: 400 });
  }
  return { ...priced, orderTotalPaise, discountPaise, couponCode, contact, split };
}
