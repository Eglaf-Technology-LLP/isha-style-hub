import { Scissors } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTimeInWords } from "@/lib/dates";
import { readSoldOutTerms, soldOutChargeLabel, type SoldOutTerms } from "@/lib/soldOutMadeToOrder";

const badge = "mr-1 inline-flex items-center gap-1 bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-foreground";

// A cart / checkout line for a sold-out size the boutique makes to order.
// fromStock / madeToOrder: the piece is partly in stock - those pieces ship
// at the normal price and only the rest are made (lib/cartSplit.ts).
// Customers see the extra days as "estimated" (client, 8 Dec 2026: days
// shown to customers carry the word "Estimated"). Before the order (cart,
// checkout) and on order pages (MadeToOrderBadge) the badge says "Make to
// order" (user, 17 Dec 2026).
export function MadeToOrderLineNote({
  terms,
  fromStock = 0,
  madeToOrder,
  className,
}: {
  terms: SoldOutTerms;
  fromStock?: number;
  madeToOrder?: number;
  className?: string;
}) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <span className={badge}>
        <Scissors className="h-3 w-3" /> Make to order
      </span>
      {fromStock > 0 && madeToOrder
        ? `Only ${fromStock} in stock, so the boutique makes the other ${madeToOrder} for you`
        : "This size is sold out, so the boutique makes it for you"}{" "}
      · {soldOutChargeLabel(terms)} per made piece · estimated {terms.days} extra days · no Cash on Delivery
    </p>
  );
}

// An order line made after the order: a Made to Order listing, or a
// sold-out size taken as Make to order (with its charge and extra days).
// The badge names which one, for every role (user, 17 Dec 2026: "Made to
// Order" is the listing type, "Make to order" the Ready to Ship "When sold
// out" choice - the same words as the form and the listing sheet).
// forBoutique adds when to start: the customer can cancel in the first 24
// hours, so making starts after that. The customer sees the extra days as
// "estimated" (client, 8 Dec 2026); the boutique and staff (showDays) see
// the plain number.
export function MadeToOrderBadge({
  madeToOrder,
  soldOutTerms,
  orderedAt,
  forBoutique = false,
  showDays = false,
  className,
}: {
  madeToOrder: boolean | null | undefined;
  soldOutTerms?: unknown;
  orderedAt?: string | null;
  forBoutique?: boolean;
  showDays?: boolean;
  className?: string;
}) {
  if (!madeToOrder) return null;
  const terms = readSoldOutTerms(soldOutTerms);
  const startAfter =
    forBoutique && orderedAt ? formatDateTimeInWords(new Date(new Date(orderedAt).getTime() + 24 * 60 * 60 * 1000)) : null;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <span className={badge}>
        <Scissors className="h-3 w-3" /> {terms ? "Make to order" : "Made to Order"}
      </span>
      {terms
        ? `${forBoutique ? "Make this piece · " : ""}No stock left in this size · ${soldOutChargeLabel(terms)} per piece · ${forBoutique || showDays ? "" : "estimated "}${terms.days} extra days`
        : forBoutique
          ? "Make this piece"
          : showDays
            ? "Made after the order"
            : "Made for you after you order"}
      {startAfter && ` · the customer can cancel until ${startAfter} - start after that`}
    </p>
  );
}
