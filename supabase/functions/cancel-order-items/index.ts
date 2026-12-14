import { corsHeaders, jsonResponse, serviceClient, getCallerUserId, isAdmin, errorMessage } from "../_shared/auth.ts";
import {
  BLOCKED_VENDOR_ORDER_STATUSES,
  cancelOneVendorOrder,
  CUSTOMER_CANCELLABLE_STATUSES,
  customerCancelDeadline,
  CUSTOMER_CANCEL_WINDOW_HOURS,
} from "../_shared/cancellation.ts";

// Covers "cancel one item", "cancel several items" (possibly spanning a
// couple of shipments), and "cancel the whole order" with one code path -
// the customer only ever picks items, never a shipment/vendor; the caller
// (OrderCancellationDialog) resolves the item selection down to the set of
// vendor_order_ids that actually need cancelling before calling this.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { vendor_order_ids, reason, refund_method } = await req.json();
    if (!Array.isArray(vendor_order_ids) || vendor_order_ids.length === 0) {
      return jsonResponse({ error: "vendor_order_ids is required" }, 400);
    }
    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return jsonResponse({ error: "A reason is required" }, 400);
    }
    // A paid order's refund: the customer's wallet or the original payment.
    if (refund_method != null && refund_method !== "wallet" && refund_method !== "original") {
      return jsonResponse({ error: "refund_method must be wallet or original" }, 400);
    }

    const userId = await getCallerUserId(req);
    if (!userId) return jsonResponse({ error: "Unauthorized" }, 401);

    const supabase = serviceClient();

    const { data: requestedVendorOrders, error: voErr } = await supabase
      .from("vendor_orders")
      .select("id, order_id, status, subtotal, shipping_cost")
      .in("id", vendor_order_ids);
    if (voErr) throw voErr;

    const foundIds = new Set((requestedVendorOrders ?? []).map((vo) => vo.id));
    const notFound = vendor_order_ids.filter((id: string) => !foundIds.has(id));

    if (!requestedVendorOrders || requestedVendorOrders.length === 0) {
      return jsonResponse({ error: "None of the given items could be found" }, 404);
    }

    // A customer's item selection only ever comes from one order's own
    // page - if these span more than one order, something is wrong with
    // the request (tampered ids, a UI bug), not a legitimate case.
    const orderIds = new Set(requestedVendorOrders.map((vo) => vo.order_id));
    if (orderIds.size > 1) {
      return jsonResponse({ error: "All items must belong to the same order" }, 400);
    }
    const orderId = requestedVendorOrders[0].order_id;

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .select("id, user_id, payment_method, payment_status, created_at")
      .eq("id", orderId)
      .maybeSingle();
    if (orderErr) throw orderErr;
    if (!order) return jsonResponse({ error: "Order not found" }, 404);

    // Order-owner-or-admin only, same as before - a vendor cancelling
    // their own sale already has shiprocket-cancel-shipment.
    const admin = await isAdmin(supabase, userId);
    if (order.user_id !== userId && !admin) return jsonResponse({ error: "Forbidden" }, 403);

    // The customer's own cancel closes 24 hours after the order was placed.
    if (!admin && Date.now() > customerCancelDeadline(order.created_at).getTime()) {
      return jsonResponse(
        {
          error: `Orders can only be cancelled within ${CUSTOMER_CANCEL_WINDOW_HOURS} hours of placing them. You can ask for a return once it's delivered.`,
        },
        403,
      );
    }

    // ...and only until the courier picks it up. (Already cancelled /
    // delivered / returned parts are skipped below, as before.)
    if (
      !admin &&
      requestedVendorOrders.some(
        (vo) => !CUSTOMER_CANCELLABLE_STATUSES.includes(vo.status) && !BLOCKED_VENDOR_ORDER_STATUSES.includes(vo.status),
      )
    ) {
      return jsonResponse(
        {
          error:
            "The courier has already picked up this order, so it can't be cancelled. Once it's delivered, you can request a Return & Refund from My Orders.",
        },
        403,
      );
    }

    const results = [];
    for (const vendorOrder of requestedVendorOrders) {
      const result = await cancelOneVendorOrder(supabase, {
        vendorOrder,
        order,
        cancelledBy: userId,
        reason,
        refundMethod: refund_method ?? undefined,
        // The order's customer (not an admin cancelling for AllBoutiqs): a
        // refund to the original payment keeps the 5% cancellation fee.
        customerCancel: order.user_id === userId,
      });
      results.push(result);
    }

    // Recompute against every sibling vendor_order currently on the order,
    // not just the ones in this request - only flips once ALL of them are
    // cancelled, mirroring how orders.payment_status is left alone rather
    // than forced into a state its check constraint can't represent when
    // only part of the order is affected.
    const { data: allVendorOrders, error: allVoErr } = await supabase
      .from("vendor_orders")
      .select("status")
      .eq("order_id", orderId);
    if (allVoErr) throw allVoErr;
    const allCancelled = (allVendorOrders ?? []).every((vo) => vo.status === "cancelled");
    if (allCancelled) {
      const { error: updateOrderErr } = await supabase
        .from("orders")
        .update({ order_status: "cancelled" })
        .eq("id", orderId);
      if (updateOrderErr) throw updateOrderErr;
    }

    // The emails: one to the customer for everything cancelled here (who,
    // why, the refund), one per part to the boutique and admins. Awaited -
    // left running after the response, they were cut off and never sent
    // (client, 8 Dec 2026: no cancel email for 5 orders). A failed email
    // never undoes the cancellation.
    const done = results.filter((r) => r.cancelled && r.cancellationId);
    if (done.length) {
      await Promise.all([
        supabase.functions
          .invoke("send-order-email", {
            body: {
              orderId,
              type: "cancelled",
              vendorOrderIds: done.map((r) => r.vendorOrderId),
              cancelledBy: order.user_id === userId ? "customer" : "allboutiqs",
              cancelReason: reason.trim(),
            },
          })
          .then(({ error }) => error && console.error("cancel-order-items: customer email failed", errorMessage(error)))
          .catch((e: unknown) => console.error("cancel-order-items: customer email failed", errorMessage(e))),
        ...done.map((result) =>
          supabase.functions
            .invoke("send-order-cancellation-notice", {
              body: { order_cancellation_id: result.cancellationId, refund_error: result.refundError },
            })
            .then(({ error }) => error && console.error("cancel-order-items: vendor/admin email failed", errorMessage(error)))
            .catch((e: unknown) => console.error("cancel-order-items: vendor/admin email failed", errorMessage(e))),
        ),
      ]);
    }

    const skipped = [
      ...results.filter((r) => !r.cancelled).map((r) => ({ vendor_order_id: r.vendorOrderId, reason: r.skippedReason })),
      ...notFound.map((id: string) => ({ vendor_order_id: id, reason: "not found" })),
    ];

    return jsonResponse({
      cancelled: results
        .filter((r) => r.cancelled)
        .map((r) => ({
          vendor_order_id: r.vendorOrderId,
          refund_id: r.refundId,
          wallet_refund: r.walletRefund,
          refund_charge: r.refundCharge,
          refund_error: r.refundError,
          was_already_shipped: r.wasAlreadyShipped,
        })),
      skipped,
    });
  } catch (e) {
    console.error("cancel-order-items error", e);
    return jsonResponse({ error: errorMessage(e) }, 500);
  }
});
