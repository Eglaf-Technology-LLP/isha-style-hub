import {
  corsHeaders,
  jsonResponse,
  serviceClient,
  getCallerUserId,
  isAdmin,
  isVendorMember,
  errorMessage,
} from "../_shared/auth.ts";
import { ensureInvoice, findInvoice, findPlatformInvoice, InvoiceError } from "../_shared/invoice.ts";
import { paymentModeName } from "../_shared/paidVia.ts";

// The customer's GST tax invoice for one boutique part of an order - see
// _shared/invoice.ts for how it's made. Issued as soon as the order is
// placed (client, 8 Dec 2026, Cash on Delivery too): the database calls
// this with the service role (issue_invoices_on_order_placed); Ship Now and
// the first request here issue it if that call failed.
// Returned with the e-way bill numbers the goods travelled on under it: the
// boutique's parcel and, on the warehouse route, the warehouse's parcel on
// its delivery challan. Returns and send-backs go on their own documents.

async function withEwayBills(
  supabase: ReturnType<typeof serviceClient>,
  result: { invoice: any; lines: any[] },
  withPlatformInvoice = false,
) {
  const { data: ewayBills } = await supabase
    .from("eway_bills")
    .select("ewb_number, ewb_date, leg, document_type, document_number")
    .eq("invoice_id", result.invoice.id)
    .in("leg", ["boutique_to_customer", "boutique_to_warehouse", "warehouse_to_customer"])
    .is("return_request_id", null)
    .is("send_back_id", null)
    .eq("status", "active")
    .not("ewb_number", "is", null)
    .order("created_at");
  // AllBoutiqs' own invoice for the courier etc. - for the customer and admins.
  const platformInvoice = withPlatformInvoice ? await findPlatformInvoice(supabase, result.invoice.vendor_order_id) : null;
  return { invoice: result.invoice, lines: result.lines, eway_bills: ewayBills ?? [], platform_invoice: platformInvoice };
}

// The database's own call (invoke_edge_function signs it with the service
// role key) - no user behind it.
function isServiceRoleCall(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { vendor_order_id } = await req.json();
    if (!vendor_order_id || typeof vendor_order_id !== "string") {
      return jsonResponse({ error: "vendor_order_id is required" }, 400);
    }

    const internal = isServiceRoleCall(req);
    const userId = internal ? null : await getCallerUserId(req);
    if (!internal && !userId) return jsonResponse({ error: "Unauthorized" }, 401);

    const supabase = serviceClient();

    const { data: vendorOrder, error: voErr } = await supabase
      .from("vendor_orders")
      .select("id, order_id, vendor_id, status, qc_status, dispatch_id")
      .eq("id", vendor_order_id)
      .maybeSingle();
    if (voErr) throw voErr;
    if (!vendorOrder) return jsonResponse({ error: "Order item not found" }, 404);

    const { data: order, error: orderErr } = await supabase
      .from("orders")
      // "*": paid_via exists only from migration 20261124100000 on.
      .select("*")
      .eq("id", vendorOrder.order_id)
      .maybeSingle();
    if (orderErr) throw orderErr;
    if (!order) return jsonResponse({ error: "Order not found" }, 404);

    const isCustomer = !!userId && order.user_id === userId;
    const isAdminUser = !!userId && !isCustomer && (await isAdmin(supabase, userId));
    // AllBoutiqs' own invoice (courier etc.) is between AllBoutiqs and the
    // customer - the boutique and the warehouse get only the goods invoice.
    const showPlatformInvoice = isCustomer || isAdminUser;
    const authorized =
      internal ||
      isCustomer ||
      isAdminUser ||
      (await isVendorMember(supabase, userId!, vendorOrder.vendor_id)) ||
      // Warehouse staff print each boutique's invoice to go in the parcel.
      (await supabase.rpc("can_operate_warehouse", { _user_id: userId })).data === true;
    if (!authorized) return jsonResponse({ error: "Forbidden" }, 403);

    const existing = await findInvoice(supabase, vendor_order_id);
    // How the customer paid, printed on the invoice ("UPI", "Cash on Delivery").
    const payment_mode = paymentModeName(order);
    const cash_on_delivery = order.payment_method === "cod";
    if (existing) {
      return jsonResponse({ ...(await withEwayBills(supabase, existing, showPlatformInvoice)), payment_mode, cash_on_delivery });
    }

    if (vendorOrder.status === "cancelled" || vendorOrder.status === "qc_failed" || vendorOrder.qc_status === "failed") {
      return jsonResponse({ error: "This item was cancelled - no invoice applies" }, 400);
    }
    // Online and wallet orders: once paid. Cash on Delivery: once the order is
    // placed - priced and its stock taken, which is when checkout claims the
    // order-placed email (orders.confirmation_email_sent_at); before that
    // checkout may still drop it. Orders from before then that are already
    // on their way count as placed too.
    const codPlaced =
      cash_on_delivery &&
      order.order_status !== "cancelled" &&
      (!!order.confirmation_email_sent_at || vendorOrder.status !== "pending" || !!vendorOrder.dispatch_id);
    if (order.payment_status !== "paid" && !codPlaced) {
      return jsonResponse(
        {
          error: cash_on_delivery
            ? "The invoice will be ready once the order is placed"
            : "An invoice can only be generated for a paid order",
        },
        400,
      );
    }

    return jsonResponse({
      ...(await withEwayBills(supabase, await ensureInvoice(supabase, vendor_order_id), showPlatformInvoice)),
      payment_mode,
      cash_on_delivery,
    });
  } catch (e) {
    console.error("generate-invoice error", e);
    if (e instanceof InvoiceError) return jsonResponse({ error: e.message }, e.status);
    return jsonResponse({ error: errorMessage(e) }, 500);
  }
});
