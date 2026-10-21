/** Pure COD advance math. Amounts are paise. No I/O. */

export const DEFAULT_COD_TERMS =
  "I agree the advance is non-refundable if I refuse delivery";

export function inrFromPaise(paise) {
  const n = Math.max(0, Math.round(Number(paise) || 0));
  const rupees = n / 100;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: rupees % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/**
 * Delhivery's create-order FAQ sends `cod_amount` and `total_amount` as rupee strings
 * (examples are whole rupees, not paise). Paise that are not divisible by 100 keep two decimals.
 */
export function rupeesStringFromPaise(paise) {
  const rupees = Math.max(0, Math.round(Number(paise) || 0)) / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

/**
 * @param {{ orderTotalPaise: number, advancePaise: number, enabled: boolean, maxOrderPaise: number|null, pinSupportsCod: boolean, requestedMode: string }} input
 */
export function codSplit(input) {
  const total = Math.max(0, Math.round(Number(input.orderTotalPaise) || 0));
  const advance = Math.max(0, Math.round(Number(input.advancePaise) || 0));
  const prepaid = {
    payment_mode: "prepaid",
    advance_paise: 0,
    balance_due_paise: 0,
    cod_amount_paise: 0,
    charge_paise: total,
    payment_status: "pending",
    reason: null,
  };

  if (input.requestedMode !== "cod_advance") return prepaid;

  if (!input.enabled) {
    return { error: "Cash on Delivery is turned off", status: 400 };
  }
  if (!input.pinSupportsCod) {
    return { error: "COD not available for this pincode", status: 400 };
  }
  if (input.maxOrderPaise != null && total > input.maxOrderPaise) {
    return { error: "This order is above the Cash on Delivery limit", status: 400 };
  }
  if (total <= advance) {
    return { ...prepaid, reason: "within_advance" };
  }

  const balance = total - advance;
  return {
    payment_mode: "cod_advance",
    advance_paise: advance,
    balance_due_paise: balance,
    cod_amount_paise: balance,
    charge_paise: advance,
    payment_status: "advance_pending",
    reason: null,
  };
}

/** Offer shown at checkout. Does not throw; the create call uses codSplit. */
export function describeCodOffer({ orderTotalPaise, advancePaise, enabled, maxOrderPaise, pinSupportsCod, terms }) {
  const total = Math.max(0, Math.round(Number(orderTotalPaise) || 0));
  const advance = Math.max(0, Math.round(Number(advancePaise) || 0));
  const base = {
    enabled: Boolean(enabled),
    offered: false,
    advance_paise: 0,
    balance_due_paise: 0,
    order_total_paise: total,
    terms: terms || DEFAULT_COD_TERMS,
    message: null,
  };
  if (!enabled) return { ...base, message: "Cash on Delivery is turned off" };
  if (!pinSupportsCod) {
    return { ...base, message: "Cash on Delivery is not offered for this address. You can still pay in full." };
  }
  if (maxOrderPaise != null && total > maxOrderPaise) {
    return { ...base, message: "This order is above the Cash on Delivery limit" };
  }
  if (total <= advance) {
    return { ...base, message: "This order is paid in full because it is within the advance." };
  }
  return {
    ...base,
    offered: true,
    advance_paise: advance,
    balance_due_paise: total - advance,
    message: null,
  };
}

/** Fields for Delhivery POST /api/cmu/create.json shipments[0]. */
export function shipmentPaymentFields(order) {
  const cod = order?.payment_mode === "cod_advance";
  const collectPaise = cod ? Number(order.balance_due_paise ?? order.cod_amount_paise) || 0 : 0;
  return {
    payment_mode: cod ? "COD" : "Pre-paid",
    cod_amount: cod ? rupeesStringFromPaise(collectPaise) : "0",
    total_amount: rupeesStringFromPaise(order?.total_paise),
  };
}

export function canShipOrder(order) {
  if (!order) return { ok: false, status: 404, error: "Order not found" };
  if (order.awb) return { ok: false, status: 409, error: "Shipment already created for this order" };
  if (order.payment_mode === "cod_advance") {
    if (order.payment_status !== "advance_paid") {
      return { ok: false, status: 400, error: "Only orders with the COD advance paid can be shipped" };
    }
    return { ok: true, cod: true };
  }
  if (order.payment_status !== "paid") {
    return { ok: false, status: 400, error: "Only paid orders can be shipped" };
  }
  return { ok: true, cod: false };
}

export function confirmationCopy({ orderNumber, paymentMode, advancePaise, balanceDuePaise, totalPaise, terms }) {
  const num = orderNumber || "your order";
  if (paymentMode === "cod_advance") {
    const policy = terms || DEFAULT_COD_TERMS;
    return `Order ${num}: advance of ${inrFromPaise(advancePaise)} is paid. Pay the delivery person ${inrFromPaise(balanceDuePaise)} in cash. ${policy}`;
  }
  return `Order ${num} is paid in full (${inrFromPaise(totalPaise)}).`;
}
