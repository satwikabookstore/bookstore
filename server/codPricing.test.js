import test from "node:test";
import assert from "node:assert/strict";
import {
  canShipOrder,
  codSplit,
  confirmationCopy,
  describeCodOffer,
  rupeesStringFromPaise,
  shipmentPaymentFields,
} from "./codPricing.js";

const advance = 10000;

test("advance is adjusted against the total", () => {
  const split = codSplit({
    orderTotalPaise: 149900,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: null,
    pinSupportsCod: true,
    requestedMode: "cod_advance",
  });
  assert.equal(split.payment_mode, "cod_advance");
  assert.equal(split.charge_paise, 10000);
  assert.equal(split.balance_due_paise, 139900);
  assert.equal(split.cod_amount_paise, 139900);
  assert.equal(rupeesStringFromPaise(split.balance_due_paise), "1399");
});

test("order within the advance is fully prepaid", () => {
  const split = codSplit({
    orderTotalPaise: 8000,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: null,
    pinSupportsCod: true,
    requestedMode: "cod_advance",
  });
  assert.equal(split.payment_mode, "prepaid");
  assert.equal(split.charge_paise, 8000);
  assert.equal(split.balance_due_paise, 0);
  assert.equal(split.reason, "within_advance");
});

test("prepaid request ignores COD even when the pin supports it", () => {
  const split = codSplit({
    orderTotalPaise: 149900,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: null,
    pinSupportsCod: true,
    requestedMode: "prepaid",
  });
  assert.equal(split.payment_mode, "prepaid");
  assert.equal(split.charge_paise, 149900);
  assert.equal(split.cod_amount_paise, 0);
});

test("COD is refused when the pin or the switch does not allow it", () => {
  const pin = codSplit({
    orderTotalPaise: 149900,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: null,
    pinSupportsCod: false,
    requestedMode: "cod_advance",
  });
  assert.equal(pin.error, "COD not available for this pincode");

  const uncovered = describeCodOffer({
    orderTotalPaise: 149900,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: null,
    pinSupportsCod: false,
  });
  assert.equal(uncovered.offered, false);
  assert.match(uncovered.message, /pay in full/i);

  const off = describeCodOffer({
    orderTotalPaise: 149900,
    advancePaise: advance,
    enabled: false,
    maxOrderPaise: null,
    pinSupportsCod: true,
  });
  assert.equal(off.offered, false);
});

test("COD maximum order value is enforced", () => {
  const split = codSplit({
    orderTotalPaise: 200000,
    advancePaise: advance,
    enabled: true,
    maxOrderPaise: 150000,
    pinSupportsCod: true,
    requestedMode: "cod_advance",
  });
  assert.equal(split.status, 400);
});

test("Delhivery collectible is the balance, prepaid collectible is zero", () => {
  const cod = shipmentPaymentFields({
    payment_mode: "cod_advance",
    total_paise: 149900,
    balance_due_paise: 139900,
  });
  assert.deepEqual(cod, { payment_mode: "COD", cod_amount: "1399", total_amount: "1499" });

  const prepaid = shipmentPaymentFields({ payment_mode: "prepaid", total_paise: 149900 });
  assert.equal(prepaid.payment_mode, "Pre-paid");
  assert.equal(prepaid.cod_amount, "0");
});

test("shipping is blocked until the advance or the full payment is recorded", () => {
  assert.equal(canShipOrder({ payment_mode: "cod_advance", payment_status: "advance_pending" }).ok, false);
  assert.equal(canShipOrder({ payment_mode: "cod_advance", payment_status: "advance_paid" }).ok, true);
  assert.equal(canShipOrder({ payment_mode: "prepaid", payment_status: "pending" }).ok, false);
  assert.equal(canShipOrder({ payment_mode: "prepaid", payment_status: "paid" }).ok, true);
  assert.equal(canShipOrder({ payment_status: "paid", awb: "123" }).status, 409);
});

test("confirmation states the advance and the cash balance", () => {
  const text = confirmationCopy({
    orderNumber: "SN-1",
    paymentMode: "cod_advance",
    advancePaise: 10000,
    balanceDuePaise: 139900,
    totalPaise: 149900,
  });
  assert.match(text, /₹100/);
  assert.match(text, /₹1,399/);
  assert.match(text, /delivery person/);
});
