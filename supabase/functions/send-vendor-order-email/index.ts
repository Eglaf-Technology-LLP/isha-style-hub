import { orderRef } from "../_shared/orderRef.ts";
import { orderLinkBase } from "../_shared/urls.ts";
import { itemOptionsLabel } from "../_shared/itemOptions.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { customisationHtml } from "../_shared/customisation.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendEmail, emailTemplate } from "../_shared/email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// The customer's own order-confirmation email (send-order-email) never
// told the vendor or admin a new order existed at all - the in-app
// notification (see the notifications migration/trigger) covers "visible
// on the dashboard without an extra click"; this covers the "also by
// email" half of the same request. One email per vendor represented in
// the order (only their own items listed), plus every admin.
const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { orderId } = await req.json();
    if (!orderId) throw new Error("Missing orderId");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, customer_name, total, payment_method, payment_status")
      .eq("id", orderId)
      .single();
    if (orderError || !order) throw new Error("Order not found");

    // Only for a placed order (Cash on Delivery, or the online payment went
    // through), and only once - checkout and the database may both ask.
    const placed = order.payment_method === "cod" || ["paid", "refunded"].includes(order.payment_status);
    if (!placed) {
      return new Response(JSON.stringify({ skipped: "payment not completed" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: claimed } = await supabase
      .from("orders")
      .update({ vendor_email_sent_at: new Date().toISOString() })
      .eq("id", orderId)
      .is("vendor_email_sent_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) {
      return new Response(JSON.stringify({ skipped: "already sent" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: items } = await supabase
      .from("order_items")
      .select("vendor_id, product_title, variant_title, size, color, quantity, price, customisation")
      .eq("order_id", orderId);

    type VendorItem = {
      product_title: string;
      variant_title: string | null;
      size: string | null;
      color: string | null;
      quantity: number;
      price: number;
      customisation?: unknown;
    };
    const byVendor = new Map<string, VendorItem[]>();
    (items ?? []).forEach((item) => {
      if (!item.vendor_id) return;
      const list = byVendor.get(item.vendor_id) ?? [];
      list.push(item);
      byVendor.set(item.vendor_id, list);
    });

    const vendorIds = [...byVendor.keys()];
    const { data: vendors } = vendorIds.length
      ? await supabase.from("vendors").select("id, name, contact_email").in("id", vendorIds)
      : { data: [] as { id: string; name: string; contact_email: string | null }[] };

    const { data: vendorOrders } = await supabase
      .from("vendor_orders")
      .select("id, vendor_id, status, subtotal, goods_value, net_payable, fees_computed_at")
      .eq("order_id", orderId);

    // "Order value ₹2,100 · Your payout ₹1,217" - the same amounts, in whole
    // rupees, as the "New order received" alert (new_order_alert_text() in
    // the database; client, 8 Dec 2026). An amount that rounds to ₹0 is left
    // out rather than shown as ₹0.
    const rupees = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;
    const amountsLine = (vo: { subtotal: number | null; goods_value: number | null; net_payable: number | null; fees_computed_at: string | null }) => {
      const value = Math.round(Number(vo.goods_value) || Number(vo.subtotal) || 0);
      const payout = vo.fees_computed_at ? Math.round(Number(vo.net_payable) || 0) : 0;
      return [value > 0 ? `Order value <strong>${rupees(value)}</strong>` : null, payout !== 0 ? `Your payout <strong>${rupees(payout)}</strong>` : null]
        .filter(Boolean)
        .join(" · ");
    };

    // The email's button opens the order (client, 1 Dec 2026): the site's
    // /vendor/confirm-order sends the signed-in boutique to its Orders with
    // this order highlighted (an admin to Admin Orders, anyone else to sign
    // in). Only the Confirm order button there confirms it.
    // The stage / live website, or localhost for an order placed from a
    // developer's copy of the site (orders.site_url, _shared/urls.ts).
    const SITE_URL = await orderLinkBase(supabase, orderId);
    const orderLinkUrl = (vendorOrderId: string) => `${SITE_URL}/vendor/confirm-order?vo=${vendorOrderId}`;

    const escapeHtml = (value: string) =>
      value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
    // "Size XS · Colour Red" under each piece, so the boutique knows what to make.
    const optionsHtml = (i: VendorItem) => {
      const label = itemOptionsLabel(i);
      return label ? `<br><span style="color:#8a8a8a; font-size:13px;">${escapeHtml(label)}</span>` : "";
    };
    const itemsHtml = (list: VendorItem[]) =>
      `<ul style="margin:0; padding-left:20px; color:#3a3a3a;">${list
        .map((i) => `<li style="margin-bottom:4px;">${i.product_title} × ${i.quantity}${optionsHtml(i)}${customisationHtml(i.customisation)}</li>`)
        .join("")}</ul>`;

    const vendorSends = (vendors ?? [])
      .filter((v) => v.contact_email)
      .map(async (v) => {
        try {
          const vendorOrder = (vendorOrders ?? []).find((vo) => vo.vendor_id === v.id);
          const canAccept = vendorOrder?.status === "pending";
          const ctaUrl = vendorOrder ? orderLinkUrl(vendorOrder.id) : `${SITE_URL}/vendor?tab=orders`;
          await sendEmail(
            v.contact_email!,
            `New order received - ${orderRef(orderId)} | AllBoutiqs`,
            emailTemplate({
              heading: "You've got a new order!",
              preheader: `A new order from ${order.customer_name} is waiting to be confirmed.`,
              bodyHtml: `
                <p style="color:#5a5a5a;">A new order from <strong>${order.customer_name}</strong> is waiting to be confirmed.</p>
                ${vendorOrder && amountsLine(vendorOrder) ? `<p style="color:#3a3a3a;">${amountsLine(vendorOrder)}</p>` : ""}
                ${itemsHtml(byVendor.get(v.id) ?? [])}
                ${canAccept ? '<p style="color:#5a5a5a; margin-top:20px;">The button opens this order in your Seller Dashboard (sign in if asked). Press <strong>Confirm order</strong> there.</p>' : ""}
              `,
              ctaLabel: canAccept ? "Confirm order" : "View order",
              ctaUrl,
            })
          );
        } catch (e) {
          console.error("send-vendor-order-email: vendor email failed", v.contact_email, e);
        }
      });

    // No email column anywhere in `public` schema - admin addresses come
    // from the Auth Admin API per user_roles row, same resolution already
    // used in send-return-status-email/send-order-cancellation-notice.
    const { data: adminRoles } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
    const adminEmails = (
      await Promise.all(
        (adminRoles ?? []).map(async (r) => {
          const { data, error } = await supabase.auth.admin.getUserById(r.user_id);
          if (error || !data.user?.email) return null;
          return data.user.email;
        })
      )
    ).filter((e): e is string => !!e);

    const adminSends = adminEmails.map((email) =>
      sendEmail(
        email,
        `New order placed - ${orderRef(orderId)} | AllBoutiqs`,
        emailTemplate({
          heading: "New order placed",
          preheader: `Order ${orderRef(orderId)} from ${order.customer_name}`,
          bodyHtml: `<p style="color:#5a5a5a;">Order ${orderRef(orderId)} from <strong>${order.customer_name}</strong> (${order.payment_method.toUpperCase()}).</p>`,
          ctaLabel: "View in Admin",
          ctaUrl: `${SITE_URL}/admin`,
        })
      ).catch((e) => console.error("send-vendor-order-email: admin email failed", email, e))
    );

    await Promise.all([...vendorSends, ...adminSends]);

    // No e-way bill request here: it is asked for when the boutique packs the
    // order (Ship Now), with its tax invoice - a Made to Order piece can ship
    // weeks after the order (client corrections Part 2, A16.1).

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error in send-vendor-order-email:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
};

serve(handler);
