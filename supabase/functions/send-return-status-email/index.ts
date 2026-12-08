import { SITE_URL } from "../_shared/urls.ts";
import { itemOptionsLabel } from "../_shared/itemOptions.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendEmail, emailTemplate } from "../_shared/email.ts";
import { money } from "../_shared/money.ts";
import { COMPANY } from "../_shared/company.ts";
import { returnRefundMethod } from "../_shared/refundMethod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface ReturnEmailRequest {
  returnRequestId: string;
  newStatus: string;
  adminNotes?: string;
  refundAmount?: number;
}

// The return's status in the words My Orders shows it with
// (returnStatusConfig in src/pages/OrderHistory.tsx) - email subject and badge.
const RETURN_STATUS_LABEL: Record<string, string> = {
  pending: "Pending Review",
  approved: "Approved",
  rejected: "Rejected",
  picked_up: "Items Picked Up",
  completed: "Completed",
  cancelled: "Cancelled",
  pickup_failed: "Pickup Issue - We're On It",
  pickup_scheduled: "Pickup Scheduled",
  at_warehouse: "Received - Being Inspected",
  qc_passed: "Passed Inspection",
  qc_failed: "Didn't Pass Inspection - Sending Back",
  replacement_shipped: "Replacement Shipped",
  returned_to_customer: "Items Sent Back to You",
};
const returnStatusLabel = (status: string) =>
  RETURN_STATUS_LABEL[status] ?? status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function getStatusContent(status: string, requestType: string) {
  const typeLabel = requestType === "exchange" ? "Exchange" : "Return";

  switch (status) {
    // The customer's request, as soon as it is made (email_customer_return_requested).
    case "pending":
      return {
        heading: `We've Received Your ${typeLabel} Request`,
        message: `We've received your ${typeLabel.toLowerCase()} request and will review it shortly. We'll email you at every step.`,
        color: "#f59e0b",
      };
    case "approved":
      return {
        heading: `Your ${typeLabel} Request Has Been Approved!`,
        message:
          requestType === "return"
            ? "We've approved your return request. Please keep the items ready for pickup."
            : "We've approved your exchange request. We'll arrange for the pickup and replacement shortly.",
        color: "#22c55e",
      };
    case "rejected":
      return {
        heading: `${typeLabel} Request Update`,
        message: `Unfortunately, we were unable to approve your ${typeLabel.toLowerCase()} request. Please see the details below for more information.`,
        color: "#ef4444",
      };
    case "picked_up":
      return {
        heading: `Items Picked Up – ${typeLabel} in Progress`,
        message:
          requestType === "return"
            ? "We've picked up the items. Your refund will be processed shortly."
            : "We've picked up the items. Your replacement will be shipped soon.",
        color: "#6366f1",
      };
    case "completed":
      return {
        heading: `${typeLabel} Completed!`,
        message:
          requestType === "return"
            ? "Your return has been completed and the refund has been processed."
            : "Your exchange has been completed. We hope you love the replacement!",
        color: "#22c55e",
      };
    case "at_warehouse":
      return {
        heading: `We've Received Your ${typeLabel}`,
        message: "Your items reached our quality-check centre. We'll inspect them shortly and let you know.",
        color: "#6366f1",
      };
    case "qc_passed":
      return {
        heading: "Your Items Passed Inspection",
        message:
          requestType === "return"
            ? "Your items passed our quality check. Your refund is being processed."
            : "Your items passed our quality check. Your replacement will be sent as soon as it is ready.",
        color: "#22c55e",
      };
    case "qc_failed":
      return {
        heading: `Your ${typeLabel} Didn't Pass Inspection`,
        message:
          "The items you sent back didn't pass our quality check, so we can't accept this request. We're sending the items back to you - see the details below.",
        color: "#ef4444",
      };
    case "replacement_shipped":
      return {
        heading: "Your Replacement Is on Its Way",
        message: "Your replacement has left our warehouse and is on its way to you.",
        color: "#6366f1",
      };
    case "pickup_failed":
      return {
        heading: `A Quick Update on Your ${typeLabel}`,
        message:
          "We ran into a hiccup getting the courier pickup scheduled. Our team has been notified and will sort this out shortly - no action is needed from you right now.",
        color: "#f59e0b",
      };
    default:
      return {
        heading: `${typeLabel} Request Update`,
        message: `Your ${typeLabel.toLowerCase()} request status has been updated.`,
        color: "#f5a623",
      };
  }
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { returnRequestId, newStatus, adminNotes, refundAmount }: ReturnEmailRequest =
      await req.json();

    if (!returnRequestId || !newStatus) {
      throw new Error("Missing returnRequestId or newStatus");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get return request
    const { data: returnReq, error: rrError } = await supabase
      .from("return_requests")
      .select("*")
      .eq("id", returnRequestId)
      .single();

    if (rrError || !returnReq) throw new Error("Return request not found");

    // Get order to find customer email
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("customer_email, customer_name, id, payment_method")
      .eq("id", returnReq.order_id)
      .single();

    if (orderError || !order) throw new Error("Order not found");

    const content = getStatusContent(newStatus, returnReq.request_type);
    const { heading, color } = content;
    let { message } = content;
    const refundMethod = returnReq.request_type === "return" ? returnRefundMethod(returnReq, order) : null;
    // What reached the customer: the refund less the refund charge (bank /
    // original payment only, never the wallet).
    const refundCharge = Number(returnReq.refund_fee ?? 0) + Number(returnReq.refund_fee_gst ?? 0);
    const refundGross = Number(refundAmount || returnReq.refund_amount || 0);
    const refundValue = money(refundGross - refundCharge);
    const chargeNote = refundCharge > 0 ? ` A refund charge of ${money(refundCharge)} (incl. GST) was deducted.` : "";
    if (newStatus === "completed" && refundMethod === "wallet") {
      message = `Your return has been completed and ${refundValue} has been added to your AllBoutiqs wallet. You can use it on your next order.`;
    } else if (newStatus === "completed" && refundMethod === "bank") {
      message = `Your return has been completed and ${refundValue} has been transferred to your bank account.${chargeNote}`;
    } else if (newStatus === "completed" && refundMethod === "original") {
      message = `Your return has been completed and ${refundValue} has been refunded to your original payment method.${chargeNote} Banks usually take 5-7 working days to show it.`;
    }

    const orderNumber = order.id.slice(0, 8).toUpperCase();
    const requestId = returnReq.id.slice(0, 8).toUpperCase();
    const items = (returnReq.items as any[]) || [];

    const itemsHtml = items
      .map(
        (item: any) => `
      <tr>
        <td style="padding: 10px; border-bottom: 1px solid #eee;">${item.product_title}</td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">
          ${itemOptionsLabel(item) || "-"}
        </td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
      </tr>`
      )
      .join("");

    const refundHtml =
      newStatus === "completed" && returnReq.request_type === "return" && (refundAmount || returnReq.refund_amount)
        ? `<div style="background: #f0fdf4; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 0; color: #166534; font-weight: bold;">Refund Amount: ${refundValue}</p>
            ${refundCharge > 0 ? `<p style="margin: 6px 0 0; color: #166534; font-size: 13px;">${money(refundGross)} less a ${money(refundCharge)} refund charge (incl. GST)</p>` : ""}
           </div>`
        : "";

    // Cash on Delivery refund by bank transfer: the customer emails their
    // bank details; the team transfers it within 5 working days of the
    // quality check.
    const bankDetailsHtml =
      refundMethod === "bank" && !["completed", "rejected", "cancelled", "qc_failed", "returned_to_customer"].includes(newStatus)
        ? `<div style="background: #fff7ed; padding: 16px; border-radius: 8px; margin: 16px 0; font-size: 14px; color: #7c2d12;">
            <p style="margin: 0 0 8px; font-weight: bold;">For your bank refund</p>
            <p style="margin: 0 0 8px;">Email these details to <a href="mailto:${COMPANY.supportEmail}" style="color:#7a2e22;">${COMPANY.supportEmail}</a> with your order number <strong>#${orderNumber}</strong>:</p>
            <p style="margin: 0 0 8px;">Account holder name · Account number · Bank name · IFSC code</p>
            <p style="margin: 0;">We transfer the refund within 5 working days after your items pass our quality check.</p>
           </div>`
        : "";

    const adminNotesHtml =
      adminNotes || returnReq.admin_notes
        ? `<div style="background: #f9f9f9; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 0 0 4px; font-weight: bold; font-size: 14px;">Note from our team:</p>
            <p style="margin: 0; color: #666;">${adminNotes || returnReq.admin_notes}</p>
           </div>`
        : "";

    const subject = `${returnReq.request_type === "exchange" ? "Exchange" : "Return"}: ${returnStatusLabel(newStatus)} - #${orderNumber} | AllBoutiqs`;

    const bodyHtml = `
      <div style="text-align: center; margin-bottom: 20px;">
        <span style="display: inline-block; background: ${color}; color: white; padding: 6px 18px; border-radius: 20px; font-weight: 700; font-size: 13px; letter-spacing:0.03em;">
          ${returnStatusLabel(newStatus).toUpperCase()}
        </span>
      </div>
      <p style="color: #5a5a5a; text-align: center;">${message}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9f6f2; border-radius:8px; padding:16px; margin:20px 0; font-size:14px;">
        <tr><td style="padding:2px 0;"><strong>Request ID:</strong> #${requestId}</td></tr>
        <tr><td style="padding:2px 0;"><strong>Order:</strong> #${orderNumber}</td></tr>
        <tr><td style="padding:2px 0;"><strong>Type:</strong> ${returnReq.request_type === "exchange" ? "Exchange" : "Return"}</td></tr>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin: 16px 0; font-size:14px;">
        <thead>
          <tr>
            <th style="padding: 8px 0; text-align: left; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">Item</th>
            <th style="padding: 8px 0; text-align: center; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">Variant</th>
            <th style="padding: 8px 0; text-align: center; border-bottom:2px solid #1a1a1a; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; color:#8a8a8a;">Qty</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      ${refundHtml}
      ${bankDetailsHtml}
      ${adminNotesHtml}
    `;

    const emailHtml = emailTemplate({
      heading,
      preheader: message,
      bodyHtml,
      ctaLabel: "View Order",
      ctaUrl: `${SITE_URL}/orders`,
    });

    const emailResult = await sendEmail(order.customer_email, subject, emailHtml);

    // pickup_failed needs a human to actually act (reschedule the pickup,
    // contact the customer) - unlike every other status here, which is
    // purely informational, this is the one case that also alerts admins
    // and the affected vendor(s), not just the customer.
    if (newStatus === "pickup_failed") {
      const orderItemIds = items.map((item: any) => item.order_item_id).filter(Boolean);
      const { data: affectedItems } = orderItemIds.length
        ? await supabase.from("order_items").select("vendor_id").in("id", orderItemIds)
        : { data: [] as { vendor_id: string | null }[] };
      const vendorIds = [
        ...new Set((affectedItems ?? []).map((i) => i.vendor_id).filter((v): v is string => !!v)),
      ];

      const { data: vendors } = vendorIds.length
        ? await supabase.from("vendors").select("contact_email").in("id", vendorIds)
        : { data: [] as { contact_email: string | null }[] };
      const vendorEmails = (vendors ?? []).map((v) => v.contact_email).filter((e): e is string => !!e);

      // No email column anywhere in `public` schema - admin addresses
      // have to come from the Auth Admin API per user_roles row, same
      // resolution already proven in send-order-cancellation-notice.
      const { data: adminRoles } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
      const adminEmails = (
        await Promise.all(
          (adminRoles ?? []).map(async (r) => {
            const { data, error } = await supabase.auth.admin.getUserById(r.user_id);
            if (error || !data.user?.email) return null;
            return data.user.email;
          }),
        )
      ).filter((e): e is string => !!e);

      const attentionSubject = `Action needed: courier pickup failed - #${requestId} | AllBoutiqs`;
      await Promise.all(
        [...vendorEmails, ...adminEmails].map((email) =>
          sendEmail(email, attentionSubject, emailHtml).catch((e) =>
            console.error("send-return-status-email: attention email failed", email, e),
          ),
        ),
      );
    }

    return new Response(JSON.stringify({ success: true, ...emailResult }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error in send-return-status-email:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
