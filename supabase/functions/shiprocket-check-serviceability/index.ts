import {
  corsHeaders,
  jsonResponse,
  serviceClient,
  getCallerUserId,
  isAdmin,
  isVendorMember,
  computeTotalWeightKg,
  checkCourierServiceability,
  courierErrorFor,
} from "../_shared/shiprocket.ts";
import { computeParcelSize, getWarehouse } from "../_shared/warehouse.ts";
import { ewayBillPreview } from "../_shared/ewayBill.ts";

// Step 1 of "Ship Now": before booking anything, show the vendor which
// couriers actually service this pickup->delivery route and at what
// price, so they pick one instead of Shiprocket silently auto-assigning.
// Read-only - no Shiprocket order/AWB is created here. On the warehouse
// route the delivery end is the AllBoutiqs warehouse, always prepaid.
// Fares go to admins only: a boutique is never shown Shiprocket's charges
// (client, 27 Nov 2026), so its list has the couriers without them.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  let admin = false;
  try {
    const { vendor_order_id, return_request_id } = await req.json();
    if (!vendor_order_id) return jsonResponse({ error: "vendor_order_id is required" }, 400);

    const userId = await getCallerUserId(req);
    if (!userId) return jsonResponse({ error: "Unauthorized" }, 401);

    const supabase = serviceClient();

    const { data: vendorOrder, error: voErr } = await supabase
      .from("vendor_orders")
      .select("id, order_id, vendor_id, subtotal")
      .eq("id", vendor_order_id)
      .maybeSingle();
    if (voErr) throw voErr;
    if (!vendorOrder) return jsonResponse({ error: "Vendor order not found" }, 404);

    admin = await isAdmin(supabase, userId);
    const authorized = admin || (await isVendorMember(supabase, userId, vendorOrder.vendor_id));
    if (!authorized) return jsonResponse({ error: "Forbidden" }, 403);

    const [{ data: order, error: orderErr }, { data: items, error: itemsErr }, { data: vendor, error: vendorErr }] =
      await Promise.all([
        supabase
          .from("orders")
          .select("shipping_address, payment_method, fulfilment_route, warehouse_id")
          .eq("id", vendorOrder.order_id)
          .single(),
        supabase.from("order_items").select("id, product_id, quantity, price").eq("vendor_order_id", vendor_order_id),
        supabase.from("vendors").select("address").eq("id", vendorOrder.vendor_id).single(),
      ]);
    if (orderErr) throw orderErr;
    if (itemsErr) throw itemsErr;
    if (vendorErr) throw vendorErr;
    if (!items || items.length === 0) return jsonResponse({ error: "No items on this vendor order" }, 400);

    const viaWarehouse = order.fulfilment_route === "warehouse" && !!order.warehouse_id;
    const warehouse = viaWarehouse ? await getWarehouse(supabase, order.warehouse_id) : null;

    // An exchange replacement weighs what the exchanged items weigh.
    let parcelItems: { product_id: string; quantity: number }[] = items;
    let movedItems: { order_item_id: string; quantity: number }[] | null = null;
    if (return_request_id) {
      const { data: rr } = await supabase.from("return_requests").select("items").eq("id", return_request_id).maybeSingle();
      const qtyByItem = new Map(((rr?.items ?? []) as any[]).map((i) => [i.order_item_id, i.quantity]));
      parcelItems = items
        .filter((i) => qtyByItem.has(i.id))
        .map((i) => ({ product_id: i.product_id, quantity: qtyByItem.get(i.id) ?? i.quantity }));
      movedItems = items
        .filter((i) => qtyByItem.has(i.id))
        .map((i) => ({ order_item_id: i.id, quantity: Number(qtyByItem.get(i.id) ?? i.quantity) }));
      if (parcelItems.length === 0) return jsonResponse({ error: "None of this exchange's items are from this boutique" }, 400);
    }

    const pickupPincode = (vendor.address as any)?.pincode;
    const deliveryPincode = warehouse ? warehouse.address.pincode : (order.shipping_address as any)?.pincode;
    if (!pickupPincode) {
      return jsonResponse({ error: "Vendor pickup address has no pincode set - complete it in Store Settings first" }, 400);
    }
    if (!deliveryPincode) {
      return jsonResponse({ error: "Order has no delivery pincode" }, 400);
    }

    const isCod = !warehouse && order.payment_method === "cod";
    const weightKg = await computeTotalWeightKg(supabase, parcelItems);
    // The box the booking will send (its products' parcel sizes).
    const size = await computeParcelSize(supabase, parcelItems);
    // The parcel's value, as the booking sends it (shiprocket-create-shipment's
    // subTotal): Shiprocket's coverage charge is a share of it.
    const declaredValue = return_request_id
      ? items.reduce(
          (sum, i) => sum + (movedItems?.find((m) => m.order_item_id === i.id)?.quantity ?? 0) * Number(i.price ?? 0),
          0,
        )
      : Number(vendorOrder.subtotal ?? 0);
    const couriers = await checkCourierServiceability(supabase, {
      pickupPincode,
      deliveryPincode,
      cod: isCod,
      weightKg,
      declaredValue,
      size,
    });

    if (couriers.length === 0) {
      return jsonResponse({
        error: `No courier currently services ${pickupPincode} -> ${deliveryPincode}. Double-check the vendor's pickup pincode is correct.`,
      }, 400);
    }

    // isCod tells the UI what these rates actually mean: when true, each
    // rate already has Shiprocket's real COD handling charge folded in
    // (confirmed directly against their API - passing cod=1 returns a
    // higher combined "rate" than cod=0 for the exact same route/weight,
    // not a separate line item); when false, this is a prepaid shipment
    // and the rate is freight only. Surfaced explicitly rather than left
    // for the UI to guess from each courier's own codAvailable flag, which
    // only means "this courier offers COD as a general capability" - true
    // for nearly every courier regardless of how this specific order will
    // actually be paid, and confusingly labeled "COD" next to a prepaid
    // order's freight-only rate before this fix.
    // Over the e-way bill limit: the dialog shows whether AllBoutiqs has made
    // it yet (any courier can be booked - AllBoutiqs is the transporter).
    const ewayBill = await ewayBillPreview(supabase, {
      vendorOrderId: vendor_order_id,
      leg: warehouse ? "boutique_to_warehouse" : "boutique_to_customer",
      returnRequestId: return_request_id ?? null,
      items: movedItems,
    });

    return jsonResponse({
      couriers: admin
        ? couriers
        : couriers.map(({ courierId, courierName, rating, recommended, etd }) => ({
            courierId,
            courierName,
            rating,
            recommended,
            etd,
          })),
      weightKg,
      isCod,
      destination: warehouse
        ? { kind: "warehouse", name: warehouse.name, city: warehouse.address.city, pincode: warehouse.address.pincode }
        : { kind: "customer", pincode: deliveryPincode },
      eway_bill: ewayBill,
    });
  } catch (e) {
    console.error("shiprocket-check-serviceability error", e);
    return jsonResponse({ error: courierErrorFor(e, admin) }, 500);
  }
});
