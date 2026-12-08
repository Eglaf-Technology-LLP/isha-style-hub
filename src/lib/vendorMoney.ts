// A boutique's money, one rule for every screen: the Dashboard's "Expected
// earnings", Payouts > Overview and the Earnings Breakdown all count the
// same orders, so their totals agree.

// A boutique order that counts for earnings and payouts - the rule the
// payout queue uses (prepare_vendor_payouts) and Admin > Payments counts by:
// not cancelled, of an order paid online / from the wallet or on Cash on
// Delivery; or cancelled / returned after it left the boutique, which keeps
// (owes) its courier & logistics charge.
export function countsForPayout(
  vo: { status: string; logistics_kept?: boolean | null },
  order: { payment_status?: string | null; payment_method?: string | null } | null,
): boolean {
  if (vo.status === "cancelled" || vo.status === "returned") return !!vo.logistics_kept;
  return (
    order?.payment_method === "cod" ||
    ["paid", "partially_refunded", "refunded"].includes(order?.payment_status ?? "")
  );
}

export interface VendorMoneyOrder {
  status: string;
  net_payable: number;
  payout_id: string | null;
  rzp_transfer_status: string | null;
  payment_status?: string;
  payment_method?: string;
  logistics_kept?: boolean | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const counts = (o: VendorMoneyOrder) => countsForPayout(o, o);
// Not in a payout yet and not sent through Razorpay Route.
const notPaidOut = (o: VendorMoneyOrder) =>
  !o.payout_id && o.rzp_transfer_status !== "released" && o.rzp_transfer_status !== "reversed";

// Orders still on their way to the customer: earned once delivered.
export function notDeliveredParts<T extends VendorMoneyOrder>(orders: T[]): T[] {
  return orders.filter(
    (o) => counts(o) && notPaidOut(o) && !["delivered", "cancelled", "returned"].includes(o.status),
  );
}

// Cancelled / returned after dispatch: the courier & logistics charge the
// boutique owes, taken off its next payout (a minus amount).
export function owedParts<T extends VendorMoneyOrder>(orders: T[]): T[] {
  return orders.filter((o) => counts(o) && notPaidOut(o) && (o.status === "cancelled" || o.status === "returned"));
}

// Everything not yet sent to the boutique's bank: orders on the way,
// delivered ones waiting for their window or the next payout, less the
// charges owed.
export function notYetPaidOut(orders: VendorMoneyOrder[]): number {
  return r2(orders.filter((o) => counts(o) && notPaidOut(o)).reduce((s, o) => s + Number(o.net_payable || 0), 0));
}
