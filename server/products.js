/**
 * Server-side product catalog. Amounts are authoritative — never trust client totals.
 * In TEST mode (RAZORPAY_TEST_FLAT_PAISE), every order is charged that flat amount
 * so you can try any item for ₹5 without changing catalog prices.
 */
export const products = {
  snakelace: {
    id: "snakelace",
    name: "Legacy necklace",
    amountInrPaise: 12900,
    amountUsd: "129.00",
  },
  "serpentine-pendant": {
    id: "serpentine-pendant",
    name: "Serpentine Pendant",
    amountInrPaise: 8900,
    amountUsd: "89.00",
  },
  "herringbone-silver": {
    id: "herringbone-silver",
    name: "Herringbone Chain",
    amountInrPaise: 6900,
    amountUsd: "69.00",
  },
  "twin-coil-layered": {
    id: "twin-coil-layered",
    name: "Twin Coil Layered",
    amountInrPaise: 9900,
    amountUsd: "99.00",
  },
  "cobra-choker": {
    id: "cobra-choker",
    name: "Cobra Choker",
    amountInrPaise: 11900,
    amountUsd: "119.00",
  },
  "ouroboros-medallion": {
    id: "ouroboros-medallion",
    name: "Ouroboros Medallion",
    amountInrPaise: 10900,
    amountUsd: "109.00",
  },
  "serpent-lariat": {
    id: "serpent-lariat",
    name: "Serpent Lariat",
    amountInrPaise: 7900,
    amountUsd: "79.00",
  },
};

function testFlatPaise() {
  const raw = process.env.RAZORPAY_TEST_FLAT_PAISE;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** @param {{ productId?: string, cart?: { productId: string, qty?: number }[] }} body */
export function computeCartTotals(body) {
  const lines =
    Array.isArray(body.cart) && body.cart.length > 0
      ? body.cart
      : body.productId
        ? [{ productId: body.productId, qty: 1 }]
        : [];

  if (lines.length === 0) {
    const err = new Error("cart or productId is required");
    err.status = 400;
    throw err;
  }

  let amountInrPaise = 0;
  let amountUsdCents = 0;
  const items = [];

  for (const line of lines) {
    const productId = String(line.productId || "").trim();
    const product = products[productId];
    const qty = Math.min(10, Math.max(1, Number(line.qty) || 1));

    // Accept any storefront slug in test — unknown items still allowed
    const name = product?.name ?? productId;
    const unitPaise = product?.amountInrPaise ?? 500;
    const unitUsd = product?.amountUsd ?? "5.00";

    amountInrPaise += unitPaise * qty;
    amountUsdCents += Math.round(parseFloat(unitUsd) * 100) * qty;
    items.push({ productId: product?.id ?? productId, name, qty });
  }

  const flat = testFlatPaise();
  if (flat != null) {
    // TEST: charge a flat ₹5 (or configured paise) no matter which items
    amountInrPaise = flat;
    amountUsdCents = Math.round((flat / 100) * 100); // keep USD display in sync for sandbox demos
  }

  return {
    items,
    amountInrPaise,
    amountUsd: (amountUsdCents / 100).toFixed(2),
    testFlatPaise: flat,
  };
}
