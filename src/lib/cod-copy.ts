export const DEFAULT_COD_TERMS = "I agree the advance is non-refundable if I refuse delivery";

export function formatInrPaise(paise: number) {
  const rupees = Math.max(0, Math.round(paise)) / 100;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: rupees % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function codConfirmationText(input: {
  orderNumber?: string;
  advancePaise: number;
  balanceDuePaise: number;
  terms?: string;
}) {
  const policy = input.terms || DEFAULT_COD_TERMS;
  return `Order ${input.orderNumber || "your order"}: advance of ${formatInrPaise(input.advancePaise)} is paid. Pay the delivery person ${formatInrPaise(input.balanceDuePaise)} in cash. ${policy}`;
}
