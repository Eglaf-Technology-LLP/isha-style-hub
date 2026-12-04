// The 24-hour unboxing rule (client, 27 Nov 2026), pointed at Return & Refund
// on 4 Dec 2026 when Report a problem was removed. Shown at checkout, in the
// "Delivered" email (send-order-email) and bell (customer_delivered_notice,
// migration 20261204100000_return_and_refund_only) and on the warehouse
// packing slip - keep the words the same everywhere.
export const UNBOXING_RULE =
  "Please open your parcel within 24 hours of delivery and record an unboxing video – for any problem, request a Return & Refund in My Orders.";
