import { Link } from "react-router-dom";
import { LEGAL_PATHS } from "@/lib/legal";
import { CANCELLATION_FEE_PCT, CUSTOMER_CANCEL_WINDOW_HOURS } from "@/lib/orderCancel";
import { UNBOXING_RULE } from "@/lib/unboxing";
import { cn } from "@/lib/utils";

// Above the Pay / Place order button (client corrections Part 2, A23.1): what
// the customer agrees to, with links, and the cancellation rule - full
// refund to the wallet, 5% cancellation fee (GST included) back to the
// original payment (client, 14 Dec 2026, as the FAQ; CANCELLATION_FEE_PCT in
// src/lib/orderCancel.ts). The links
// open in a new tab so the checkout isn't lost. `compact` (the phone bar)
// leaves out the cancellation rule; the full note sits above the button in
// the order summary. The links are in the site's link colour, underlined, so
// they read as links (client, 16 Dec 2026 point 4).
export function CheckoutTermsNote({ compact = false, className }: { compact?: boolean; className?: string }) {
  const link = (to: string, label: string) => (
    <Link
      to={to}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-2 hover:text-maroon-deep"
    >
      {label}
    </Link>
  );
  return (
    <div className={cn("space-y-1.5 text-muted-foreground", compact ? "text-[10px] leading-snug" : "text-xs leading-relaxed", className)}>
      <p>
        By placing this order you agree to the {link(LEGAL_PATHS.terms, "Terms & Conditions")},{" "}
        {link(LEGAL_PATHS.returns, "Return & Refund Policy")} and {link(LEGAL_PATHS.privacy, "Privacy Policy")}.
      </p>
      {!compact && (
        <>
          <p>
            You can cancel within {CUSTOMER_CANCEL_WINDOW_HOURS} hours of placing the order, until the courier picks it
            up - full refund to your AllBoutiqs Wallet, or to your original payment less a {CANCELLATION_FEE_PCT}%
            cancellation fee (GST included). If the boutique or AllBoutiqs cancels it, you get a full refund.
          </p>
          {/* The 24-hour unboxing rule (client, 27 Nov 2026), also in the
              Delivered email / bell and on the packing slip. */}
          <p className="font-medium text-foreground">{UNBOXING_RULE}</p>
        </>
      )}
    </div>
  );
}
