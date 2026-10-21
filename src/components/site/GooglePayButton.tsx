import { cn } from "@/lib/utils";

type Props = {
  amountLabel: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
};

/** Prominent Google Pay CTA for Indian checkout — opens GPay/UPI, not a card form. */
export function GooglePayButton({ amountLabel, onClick, disabled, className }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group relative flex w-full items-center justify-center gap-3 rounded-sm bg-[#1a73e8] px-6 py-4 text-white transition hover:bg-[#1557b0] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <GPayMark />
      <span className="text-sm font-medium tracking-wide">Pay {amountLabel} with Google Pay</span>
    </button>
  );
}

function GPayMark() {
  return (
    <span className="flex h-8 items-center rounded-sm bg-white px-2.5" aria-hidden>
      <svg viewBox="0 0 48 20" className="h-4 w-auto" role="img">
        <text x="0" y="15" fontFamily="Arial, sans-serif" fontSize="14" fontWeight="700" fill="#5f6368">
          G
        </text>
        <text x="11" y="15" fontFamily="Arial, sans-serif" fontSize="14" fontWeight="700" fill="#5f6368">
          Pay
        </text>
      </svg>
    </span>
  );
}
