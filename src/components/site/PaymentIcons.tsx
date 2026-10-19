const methods = ["VISA", "Mastercard", "AMEX", "Apple Pay", "Google Pay", "PayPal", "UPI"];

export function PaymentIcons() {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-2" aria-label="Accepted payment methods">
      {methods.map((m) => (
        <li key={m} className="rounded-sm border border-current/20 px-2 py-1 text-[0.6rem] font-semibold tracking-wider opacity-70">
          {m}
        </li>
      ))}
    </ul>
  );
}
