import { SITE_URL } from "../_shared/urls.ts";
import { itemOptionsLabel } from "../_shared/itemOptions.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { customisationSummary } from "../_shared/customisation.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendEmail, emailTemplate } from "../_shared/email.ts";
import { formatDateInWords, formatDateInWordsWithDay } from "../_shared/dates.ts";
import { money } from "../_shared/money.ts";
import { paidViaLabel, paymentModeLine } from "../_shared/paidVia.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// The customer's email at every step (client, 8 Dec 2026), in the words of
// the order tracker on My Orders (src/lib/orderStatus.ts): Order placed,
// Being prepared, (At our quality-check centre,) Packed and shipped /
// Shipped, Out for delivery, Delivered - never the boutique's name.
// * "confirmation": Order placed - sent by checkout.
// * "confirmed" .. "delivered": per shipment, by the
//   notify_customer_order_status trigger when a vendor_order's status changes.
// * "cancelled": by whoever cancelled (cancel-order-items, vendor-cancel-order,
//   warehouse-actions), once per cancellation, after it is done: who
//   cancelled, why, and the refund - how much, where to and by when.
// * "refunded": a refund through the payment gateway reached the customer
//   (refunds.status processed - email_customer_refund_done trigger).
// * "credit_note": a GST credit note was issued on their invoice
//   (email_customer_credit_note trigger).
// Returns have their own emails (send-return-status-email).
type EmailType =
  | "confirmation"
  | "confirmed"
  | "shipped"
  | "out_for_delivery"
  | "delivery_failed"
  | "delivered"
  | "cancelled"
  | "refunded"
  | "credit_note";

interface OrderEmailRequest {
  orderId: string;
  type: EmailType;
  // The boutique's part of the order this update is about. Required for
  // the delivery steps.
  vendorOrderId?: string;
  // "cancelled": every part cancelled in this one cancellation (one email).
  vendorOrderIds?: string[];
  // Warehouse route: the warehouse's parcel this update is about - the
  // email then lists every item in that parcel, whichever boutique it's from.
  dispatchId?: string | null;
  // "cancelled": who cancelled, and the reason as the customer may read it
  // (a boutique's own words are never passed on).
  cancelledBy?: "customer" | "seller" | "allboutiqs";
  cancelReason?: string;
  refundId?: string;
  creditNoteId?: string;
}

type StepKey = "placed" | "preparing" | "shipped" | "out_for_delivery" | "delivered";
const DIRECT_STEPS: [StepKey | "qc", string][] = [
  ["placed", "Order placed"],
  ["preparing", "Being prepared"],
  ["shipped", "Shipped"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
];
const WAREHOUSE_STEPS: [StepKey | "qc", string][] = [
  ["placed", "Order placed"],
  ["preparing", "Being prepared"],
  ["qc", "At our quality-check centre"],
  ["shipped", "Packed and shipped"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
];
const STEP_FOR: Partial<Record<EmailType, StepKey>> = {
  confirmation: "placed",
  confirmed: "preparing",
  shipped: "shipped",
  out_for_delivery: "out_for_delivery",
  delivery_failed: "out_for_delivery",
  delivered: "delivered",
};

// A gateway refund reaches the customer in 5-7 working days (the words on
// My Orders, REFUND_PROCESSING_NOTE).
const REFUND_WORKING_DAYS = 7;
function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return d;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const CREDIT_NOTE_REASON: Record<string, string> = {
  return: "Items returned",
  cancelled: "Order cancelled",
  undelivered: "Order could not be delivered",
};

// Status updates may only come from our own server (the trigger or another
// function, using the service-role key) - otherwise anyone could send a
// customer a fake "delivered" email. The order-placed email is still sent
// from checkout.
function isServiceRoleCall(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  try {
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return claims.role === "service_role";
  } catch {
    return false;
  }
}

const escapeHtml = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Email-safe progress tracker (tables only, no CSS the big clients drop).
// Each step's cell carries its own left/right line segments, so the line
// runs through the middle of the dots in every client.
function progressTracker(steps: string[], current: number, failedAt: number | null): string {
  const maroon = "#7a2e22";
  const amber = "#b45309";
  const track = "#e6ddd4";
  const last = steps.length - 1;
  const width = `${Math.floor(100 / steps.length)}%`;
  const segment = (color: string) =>
    `<td valign="middle" style="padding:0;"><div style="height:3px; background:${color}; font-size:0; line-height:0;">&nbsp;</div></td>`;
  const cells = steps.map((label, i) => {
    const failed = failedAt === i;
    const done = i < current || (i === current && failedAt === null);
    const isCurrent = i === current;
    const dotBg = failed ? amber : done ? maroon : "#ffffff";
    const dotBorder = failed ? amber : done || isCurrent ? maroon : "#d9cfc6";
    const mark = failed ? "!" : done ? "&#10003;" : "&nbsp;";
    const labelColor = failed ? amber : done || isCurrent ? "#1a1a1a" : "#9a9a9a";
    return `<td width="${width}" align="center" valign="top" style="padding:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${segment(i === 0 ? "transparent" : i <= current ? maroon : track)}
        <td width="26" valign="middle" style="width:26px; padding:0;"><div style="width:22px; height:22px; border-radius:50%; background:${dotBg}; border:2px solid ${dotBorder}; color:#ffffff; font-size:12px; font-weight:700; line-height:22px; text-align:center;">${mark}</div></td>
        ${segment(i === last ? "transparent" : i + 1 <= current ? maroon : track)}
      </tr></table>
      <div style="margin-top:6px; padding:0 2px; font-size:11px; line-height:1.3; color:${labelColor}; font-weight:${isCurrent ? 700 : 400};">${failed ? "Attempt failed" : label}</div>
    </td>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr>${cells}</tr></table>`;
}

const infoBox = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9f6f2; border-radius:8px; margin:20px 0; font-size:14px;">
    <tr><td style="padding:14px 16px;">
      ${rows.map(([k, v]) => `<div style="padding:2px 0;"><strong style="color:#1a1a1a;">${k}:</strong> <span style="color:#3a3a3a;">${v}</span></div>`).join("")}
    </td></tr>
  </table>`;

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { orderId, type, vendorOrderId, vendorOrderIds, dispatchId, cancelledBy, cancelReason, refundId, creditNoteId }: OrderEmailRequest =
      await req.json();

    if (!orderId || !type) {
      throw new Error("Missing orderId or type");
    }
    if (type !== "confirmation" && !isServiceRoleCall(req)) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (orderError || !order) {
      throw new Error("Order not found");
    }

    // The order-placed email: only once the order is really placed (Cash on
    // Delivery, or the online payment went through), and only once -
    // checkout, payment verification and the database may all ask for it.
    let claimedConfirmation = false;
    if (type === "confirmation") {
      const placed = order.payment_method === "cod" || ["paid", "refunded"].includes(order.payment_status);
      if (!placed) {
        return new Response(JSON.stringify({ skipped: "payment not completed" }), {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const { data: claimed } = await supabase
        .from("orders")
        .update({ confirmation_email_sent_at: new Date().toISOString() })
        .eq("id", orderId)
        .is("confirmation_email_sent_at", null)
        .select("id")
        .maybeSingle();
      if (!claimed) {
        return new Response(JSON.stringify({ skipped: "already sent" }), {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      claimedConfirmation = true;
    }

    const { data: allItems } = await supabase
      .from("order_items")
      .select("*")
      .eq("order_id", orderId);

    const { data: vendorOrders } = await supabase
      .from("vendor_orders")
      .select("id, dispatch_id, status, vendor:vendors(name)")
      .eq("order_id", orderId);
    const thisVendorOrder = (vendorOrders ?? []).find((v: any) => v.id === vendorOrderId) as any;
    const viaWarehouse = order.fulfilment_route === "warehouse";
    const isDeliveryStep = type in STEP_FOR && type !== "confirmation";
    // Refund and credit note emails are about money, not the items.
    const aboutMoney = type === "refunded" || type === "credit_note";
    // Warehouse parcel: the boutique orders packed in it.
    const parcelVendorOrders = dispatchId
      ? (vendorOrders ?? []).filter((v: any) => v.dispatch_id === dispatchId)
      : thisVendorOrder
        ? [thisVendorOrder]
        : [];
    const parcelVendorOrderIds = new Set(parcelVendorOrders.map((v: any) => v.id));
    const liveVendorOrders = (vendorOrders ?? []).filter((v: any) => v.status !== "cancelled");
    // Warehouse route: only a parcel's own updates can be "part of your
    // order" (the confirmation covers the whole order).
    const multiBoutique = viaWarehouse
      ? isDeliveryStep && type !== "confirmed" && liveVendorOrders.some((v: any) => !parcelVendorOrderIds.has(v.id))
      : (vendorOrders?.length ?? 0) > 1;

    if (isDeliveryStep && parcelVendorOrders.length === 0 && !(viaWarehouse && type === "confirmed")) {
      throw new Error("vendorOrderId is required for delivery updates");
    }

    // Delivery updates list only the items in this shipment (the warehouse's
    // confirmation covers the whole order).
    const items =
      isDeliveryStep && !(viaWarehouse && type === "confirmed")
        ? (allItems ?? []).filter((i: any) => parcelVendorOrderIds.has(i.vendor_order_id))
        : allItems ?? [];

    const { data: shipment } = !isDeliveryStep
      ? { data: null }
      : dispatchId
        ? await supabase
            .from("shipments")
            .select("awb_code, courier_name, estimated_delivery_date")
            .eq("dispatch_id", dispatchId)
            .eq("shipment_type", "warehouse_to_customer")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : await supabase
            .from("shipments")
            .select("awb_code, courier_name, estimated_delivery_date")
            .eq("vendor_order_id", vendorOrderId)
            .in("shipment_type", ["forward", "exchange_forward"])
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

    // Sent once the cancellation is done, so the parts' statuses are final:
    // any part not cancelled means the rest of the order goes on.
    const isPartialCancellation = type === "cancelled" && liveVendorOrders.length > 0;

    const orderNumber = order.id.slice(0, 8).toUpperCase();
    const partNote =
      isDeliveryStep && multiBoutique
        ? viaWarehouse
          ? `<p style="color:#6a6a6a; font-size:13px; margin:0 0 4px;">This parcel has part of your order. The rest will follow in a separate parcel, and you'll get updates for it too.</p>`
          : `<p style="color:#6a6a6a; font-size:13px; margin:0 0 4px;">This update is for some of the items in your order. The others are shipped separately, and you'll get updates for them too.</p>`
        : "";
    const trackingUrl = shipment?.awb_code ? `https://shiprocket.co/tracking/${encodeURIComponent(shipment.awb_code)}` : null;
    const eta = shipment?.estimated_delivery_date
      ? formatDateInWordsWithDay(shipment.estimated_delivery_date)
      : null;
    const orderUrl = `${SITE_URL}/orders?focus=${order.id}`;

    let subject: string;
    let heading: string;
    let message: string;
    let extraHtml = "";
    let cta = { label: "View Order", url: orderUrl };

    switch (type) {
      case "confirmation":
        subject = `Order placed - #${orderNumber} | AllBoutiqs`;
        heading = "Thank you for your order!";
        message = "We've received your order. We'll email you when it's being prepared, and again at every step until it reaches you.";
        break;
      case "confirmed":
        subject = `Being prepared - #${orderNumber} | AllBoutiqs`;
        heading = "Your order is being prepared";
        message = viaWarehouse
          ? "Your order is confirmed and being prepared. We'll check and pack it at our quality-check centre, then email you the tracking details as soon as it ships."
          : "Your order is confirmed and being prepared. We'll email you the tracking details as soon as it ships.";
        break;
      case "shipped":
        subject = `${viaWarehouse ? "Packed and shipped" : "Shipped"} - #${orderNumber} | AllBoutiqs`;
        heading = "Your order is on its way!";
        message = viaWarehouse
          ? "Your order was checked and packed at our quality-check centre and handed to the courier."
          : "Your order has been handed to the courier.";
        extraHtml = infoBox([
          ...(shipment?.courier_name ? [["Courier", escapeHtml(shipment.courier_name)] as [string, string]] : []),
          ...(shipment?.awb_code ? [["AWB (tracking number)", escapeHtml(shipment.awb_code)] as [string, string]] : []),
          ...(trackingUrl
            ? [["Track it", `<a href="${trackingUrl}" style="color:#7a2e22;">${escapeHtml(trackingUrl)}</a>`] as [string, string]]
            : []),
          ...(eta ? [["Expected delivery", eta] as [string, string]] : []),
        ]);
        if (trackingUrl) cta = { label: "Track Your Package", url: trackingUrl };
        break;
      case "out_for_delivery":
        subject = `Out for delivery - #${orderNumber} | AllBoutiqs`;
        heading = "Your order is out for delivery";
        message = `Your order should reach you today. Please keep your phone reachable for the delivery partner${
          order.payment_method === "cod" ? ", and keep the Cash on Delivery amount ready" : ""
        }.`;
        if (trackingUrl) cta = { label: "Track Your Package", url: trackingUrl };
        break;
      case "delivery_failed":
        subject = `Delivery attempt unsuccessful - #${orderNumber} | AllBoutiqs`;
        heading = "We couldn't deliver your order today";
        message =
          "The courier tried to deliver your order but couldn't complete it. They'll try again - please keep your phone reachable. If you need to change anything, just reply to this email.";
        if (trackingUrl) cta = { label: "Track Your Package", url: trackingUrl };
        break;
      case "delivered": {
        // One return window for every boutique, in hours (AllBoutiqs sets it).
        const { data: settings } = await supabase.from("platform_settings").select("return_window_hours").maybeSingle();
        const windowHours = Number(settings?.return_window_hours ?? 24);
        subject = `Delivered - #${orderNumber} | AllBoutiqs`;
        heading = "Your order has been delivered!";
        // The 24-hour unboxing rule (client, 27 Nov 2026) - same words as
        // UNBOXING_RULE in src/lib/unboxing.ts. No Report a problem and
        // no exchange since 4 Dec 2026: only Return & Refund.
        message = `We hope you love it! Please open your parcel within 24 hours of delivery and record an unboxing video – for any problem, request a Return & Refund in My Orders within ${windowHours} hours of delivery.`;
        break;
      }
      case "cancelled": {
        // The parts cancelled in this one cancellation.
        const partIds = vendorOrderIds?.length ? vendorOrderIds : vendorOrderId ? [vendorOrderId] : [];
        if (!partIds.length) throw new Error("vendorOrderIds is required for a cancellation");
        const { data: cancellationRows } = await supabase
          .from("order_cancellations")
          .select("vendor_order_id, cancelled_by, reason, refund_id, refund_amount, refund_fee, refund_fee_gst, created_at")
          .in("vendor_order_id", partIds)
          .order("created_at", { ascending: false });
        const latest = new Map<string, any>();
        for (const c of cancellationRows ?? []) if (!latest.has(c.vendor_order_id)) latest.set(c.vendor_order_id, c);
        const cancellations = [...latest.values()];
        const { data: walletRows } = await supabase
          .from("wallet_transactions")
          .select("amount")
          .in("vendor_order_id", partIds)
          .eq("kind", "cancellation_refund");
        const refundIds = cancellations.map((c) => c.refund_id).filter(Boolean);
        const { data: gatewayRows } = refundIds.length
          ? await supabase.from("refunds").select("amount").in("id", refundIds)
          : { data: [] as { amount: number }[] };
        const sum = (rows: any[] | null | undefined, f: (r: any) => number) => round2((rows ?? []).reduce((s, r) => s + f(r), 0));
        const due = sum(cancellations, (c) => Number(c.refund_amount ?? 0));
        const charge = sum(cancellations, (c) => Number(c.refund_fee ?? 0) + Number(c.refund_fee_gst ?? 0));
        const toWallet = sum(walletRows, (r) => Number(r.amount));
        const sentToGateway = sum(gatewayRows, (r) => Number(r.amount));
        // Owed but the automatic refund failed: our team sends it to the
        // original payment, in the same time.
        const toOriginal = round2(Math.max(0, due - charge - toWallet - sentToGateway) + sentToGateway);
        const cancelledAt = cancellations[0]?.created_at ? new Date(cancellations[0].created_at) : new Date();

        // Who cancelled: as the caller says; else the customer if it was
        // their own account, otherwise AllBoutiqs.
        const role =
          cancelledBy ?? (cancellations.some((c) => c.cancelled_by && c.cancelled_by === order.user_id) ? "customer" : "allboutiqs");
        const who = role === "customer" ? "You" : role === "seller" ? "The seller" : "AllBoutiqs";
        const reasonText =
          cancelReason?.trim() ||
          (role === "customer" ? String(cancellations[0]?.reason ?? "").trim() : "") ||
          (role === "seller" ? "The seller couldn't fulfil it." : "");

        const paidVia = paidViaLabel(order.paid_via);
        const rows: [string, string][] = [["Cancelled by", who]];
        if (reasonText) rows.push(["Reason", escapeHtml(reasonText)]);
        const refundTotal = round2(due - charge);
        if (refundTotal <= 0) {
          rows.push([
            "Refund",
            order.payment_method === "cod" && order.payment_status !== "paid"
              ? "Nothing to refund - no payment was taken for this Cash on Delivery order"
              : "Nothing to refund",
          ]);
        } else {
          rows.push([
            "Refund amount",
            charge > 0 ? `${money(refundTotal)} (${money(due)} less a ${money(charge)} cancellation fee, GST included)` : money(refundTotal),
          ]);
          if (toWallet > 0) {
            rows.push(["Refunded to", `${money(toWallet)} to your AllBoutiqs wallet - added now, ready for your next order`]);
          }
          if (toOriginal > 0) {
            rows.push([
              toWallet > 0 ? "Being refunded to" : "Refund to",
              `${money(toOriginal)} to your original payment method${paidVia ? ` (${escapeHtml(paidVia)})` : ""}`,
            ]);
            rows.push([
              "Refund by",
              `${formatDateInWordsWithDay(addWorkingDays(cancelledAt, REFUND_WORKING_DAYS).toISOString())} (within 5-7 working days)`,
            ]);
          }
        }
        extraHtml = infoBox(rows);

        if (isPartialCancellation) {
          subject = `Part of your order cancelled - #${orderNumber} | AllBoutiqs`;
          heading = "Part of your order has been cancelled";
          message = "The items below have been cancelled. The rest of your order is still on its way to you.";
        } else {
          subject = `Order cancelled - #${orderNumber} | AllBoutiqs`;
          heading = "Your order has been cancelled";
          message = role === "customer" ? "Your order has been cancelled as you asked." : "We're sorry - your order had to be cancelled.";
        }
        // The cancelled items, not the whole order.
        const cancelledIds = new Set(partIds);
        items.splice(0, items.length, ...(allItems ?? []).filter((i: any) => cancelledIds.has(i.vendor_order_id)));
        break;
      }
      case "refunded": {
        if (!refundId) throw new Error("refundId is required");
        const { data: refund } = await supabase
          .from("refunds")
          .select("amount, status, gateway_processed_at, return_request_id")
          .eq("id", refundId)
          .maybeSingle();
        if (!refund || refund.status !== "processed") {
          return new Response(JSON.stringify({ skipped: "refund not processed" }), {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }
        const paidVia = paidViaLabel(order.paid_via);
        subject = `Refunded - #${orderNumber} | AllBoutiqs`;
        heading = "Your refund is done";
        message = `${money(refund.amount)} has been refunded to your original payment method${
          paidVia ? ` (${escapeHtml(paidVia)})` : ""
        }. Your bank can take a few more days to show it.`;
        extraHtml = infoBox([
          ["Refund amount", money(refund.amount)],
          ["Refunded to", `Your original payment method${paidVia ? ` (${escapeHtml(paidVia)})` : ""}`],
          ["Refunded on", formatDateInWords(refund.gateway_processed_at ?? new Date().toISOString())],
          ["For", refund.return_request_id ? "Your return" : order.order_status === "cancelled" ? "Your cancelled order" : "Your order"],
        ]);
        break;
      }
      case "credit_note": {
        if (!creditNoteId) throw new Error("creditNoteId is required");
        const { data: note } = await supabase
          .from("credit_notes")
          .select("credit_note_number, issued_at, reason, invoice_number, invoice_date, total")
          .eq("id", creditNoteId)
          .maybeSingle();
        if (!note) throw new Error("Credit note not found");
        subject = `Credit note ${note.credit_note_number} - #${orderNumber} | AllBoutiqs`;
        heading = "A GST credit note has been issued";
        message = `We've issued a GST credit note against your tax invoice ${escapeHtml(note.invoice_number)}. You can view and download it in My Orders.`;
        extraHtml = infoBox([
          ["Credit note no.", escapeHtml(note.credit_note_number)],
          ["Credit note date", formatDateInWords(note.issued_at)],
          ["Against invoice", `${escapeHtml(note.invoice_number)}, dated ${formatDateInWords(note.invoice_date)}`],
          ["Reason", CREDIT_NOTE_REASON[note.reason] ?? escapeHtml(note.reason)],
          ["Credit note value", money(note.total)],
        ]);
        break;
      }
      default:
        throw new Error("Invalid email type");
    }

    const steps = viaWarehouse ? WAREHOUSE_STEPS : DIRECT_STEPS;
    const stepKey = STEP_FOR[type];
    const step = stepKey === undefined ? -1 : steps.findIndex(([k]) => k === stepKey);
    const tracker =
      step < 0 ? "" : progressTracker(steps.map(([, label]) => label), step, type === "delivery_failed" ? step : null);

    const itemsHtml = items.map((item: any) => `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #f0f0f0;">
          <strong style="color:#1a1a1a;">${escapeHtml(item.product_title)}</strong>
          ${
            itemOptionsLabel(item)
              ? `<br><span style="color: #8a8a8a; font-size:13px;">${escapeHtml(itemOptionsLabel(item))}</span>`
              : ""
          }
          ${item.customisation ? `<br><span style="color: #8a8a8a; font-size:13px;">Customised: ${escapeHtml(customisationSummary(item.customisation))}</span>` : ""}
        </td>
        <td style="padding: 12px 0; border-bottom: 1px solid #f0f0f0; text-align: center;">${item.quantity}</td>
        <td style="padding: 12px 0; border-bottom: 1px solid #f0f0f0; text-align: right;">${money((item.price * item.quantity))}</td>
      </tr>
    `).join("");

    // The order total only makes sense when the email lists the whole order.
    const showTotal = (!isDeliveryStep || !multiBoutique) && type !== "cancelled";
    const shippingAddress = order.shipping_address as any;

    // How the customer paid: "Paid by UPI", or "Pay ₹X in cash when it
    // arrives" - with the amount only when the courier collects the whole
    // order total (one parcel, nothing cancelled). Left out once a Cash on
    // Delivery order is cancelled in full - there is nothing to pay.
    const anyCancelled = (vendorOrders ?? []).some((v: any) => v.status === "cancelled");
    const codCancelled = order.payment_method === "cod" && (order.order_status === "cancelled" || liveVendorOrders.length === 0);
    const paymentLine = codCancelled
      ? null
      : paymentModeLine(order, money, !anyCancelled && (type === "confirmation" || !multiBoutique) ? Number(order.total) : null);

    const bodyHtml = `
      <p style="color:#5a5a5a; margin:0 0 4px;">${message}</p>
      ${tracker}
      ${extraHtml}
      ${infoBox([
        ["Order", `#${orderNumber}`],
        ["Placed on", formatDateInWords(order.created_at)],
        ...(paymentLine ? [["Payment", escapeHtml(paymentLine)] as [string, string]] : []),
      ])}
      ${partNote}
      ${aboutMoney ? "" : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse; font-size:14px;">
        <thead>
          <tr>
            <th style="padding: 8px 0; text-align: left; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">${isDeliveryStep && multiBoutique ? "Items in this shipment" : type === "cancelled" ? "Cancelled items" : "Item"}</th>
            <th style="padding: 8px 0; text-align: center; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">Qty</th>
            <th style="padding: 8px 0; text-align: right; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">Price</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
        ${
          showTotal
            ? `<tfoot>
          ${
            Number(order.cod_charge) > 0
              ? `<tr>
            <td colspan="2" style="padding: 12px 16px 0 0; text-align: right; border-top: 2px solid #1a1a1a; color:#5a5a5a;">Cash on Delivery fee (incl. GST)</td>
            <td style="padding: 12px 0 0; text-align: right; border-top: 2px solid #1a1a1a; color:#5a5a5a;">${money(order.cod_charge)}</td>
          </tr>`
              : ""
          }
          <tr style="font-weight: 700;">
            <td colspan="2" style="padding: 12px 16px 12px 0; text-align: right; border-top: 2px solid #1a1a1a;">Total</td>
            <td style="padding: 12px 0; text-align: right; border-top: 2px solid #1a1a1a;">${money(order.total)}</td>
          </tr>
          ${
            Number(order.wallet_amount) > 0
              ? `<tr>
            <td colspan="2" style="padding: 0 16px 12px 0; text-align: right; color:#5a5a5a;">Paid from your AllBoutiqs wallet</td>
            <td style="padding: 0 0 12px; text-align: right; color:#5a5a5a;">${money(order.wallet_amount)}</td>
          </tr>`
              : ""
          }
        </tfoot>`
            : ""
        }
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9f6f2; border-radius:8px; margin-top:20px; font-size:14px;">
        <tr><td style="padding:14px 16px;">
          <p style="margin:0 0 6px; font-weight:700; color:#1a1a1a;">Delivery Address</p>
          <p style="margin:0; color:#5a5a5a; line-height:1.6;">${escapeHtml(order.customer_name)}<br>
          ${escapeHtml(shippingAddress?.address_line1)}<br>
          ${escapeHtml(shippingAddress?.city)}, ${escapeHtml(shippingAddress?.state)} - ${escapeHtml(shippingAddress?.pincode)}<br>
          ${escapeHtml(order.customer_phone)}</p>
        </td></tr>
      </table>`}
    `;

    const emailHtml = emailTemplate({
      heading,
      preheader: message.replace(/<[^>]+>/g, ""),
      bodyHtml,
      ctaLabel: cta.label,
      ctaUrl: cta.url,
    });

    let emailResult;
    try {
      emailResult = await sendEmail(order.customer_email, subject, emailHtml);
    } catch (sendErr) {
      // Not sent - let a later request try again.
      if (claimedConfirmation) {
        await supabase.from("orders").update({ confirmation_email_sent_at: null }).eq("id", orderId);
      }
      throw sendErr;
    }

    return new Response(
      JSON.stringify({ success: true, ...emailResult }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: any) {
    console.error("Error in send-order-email:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
