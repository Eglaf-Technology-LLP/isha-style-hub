-- Commission is fixed when the order is placed (user, 17 Dec 2026, client
-- point 7): the rate in force at that moment applies to that order for good.
-- A later change to the boutique's commission_rate, its Founding status or
-- the founding dates does not change orders already placed.
--
-- Before this, compute_vendor_order_fees took effective_commission_pct() -
-- the boutique's settings of TODAY, for the order's date - every time a
-- part's fees were worked out again (a status change, a return, the EMI
-- method, a one-off recompute). On live, Sarwari Couture's 1 Dec orders were
-- placed at 0% (Founding Boutique then); after it left the founding list the
-- 14 Dec recompute (20261214100000) moved its two prepaid parts to 10%,
-- while its three COD parts stayed at 0%.
--
-- 1. set_order_commission_rate: a new boutique part gets
--    effective_commission_pct() at the order's time, whatever the browser
--    sent (checkout sends the boutique's own rate, without the founding 0%).
-- 2. compute_vendor_order_fees uses the part's stored commission_rate.
--    protect_vendor_order_payout_fields already keeps boutiques and customers
--    from changing it; an admin can still correct one part on purpose.
-- 3. Data: the two Sarwari Couture parts back to 0% (orders DE42315F and
--    60C67FD4 of 1 Dec 2026), only while not paid out, transferred or on a
--    fee invoice. These ids exist on live only; elsewhere this step does
--    nothing.

-- ---------------------------------------------------------------------------
-- 1. The rate at the order's time
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_order_commission_rate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.commission_rate := coalesce(
    public.effective_commission_pct(
      NEW.vendor_id,
      coalesce((SELECT o.created_at FROM public.orders o WHERE o.id = NEW.order_id), now())
    ),
    NEW.commission_rate
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_order_commission_rate_trigger ON public.vendor_orders;
CREATE TRIGGER set_order_commission_rate_trigger
  BEFORE INSERT ON public.vendor_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_commission_rate();

COMMENT ON COLUMN public.vendor_orders.commission_rate IS
  'Commission % fixed when the order was placed (effective_commission_pct at the order''s time); later changes to the boutique do not change it (17 Dec 2026)';

-- ---------------------------------------------------------------------------
-- 2. The fees of a part: as 20261214100000_payment_processing_fee_emi, with
--    the stored commission rate
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.compute_vendor_order_fees(_vendor_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  vo public.vendor_orders;
  o public.orders;
  r public.platform_rates;
  it record;
  v_gstin text;
  v_pan text;
  v_constitution text;
  v_supply text;
  v_gross numeric;
  v_disc numeric;
  v_net numeric;
  v_rate numeric;
  v_taxable numeric;
  v_goods numeric := 0;
  v_product numeric := 0;
  v_gst numeric := 0;
  v_pieces integer := 0;
  v_kept integer;
  v_gone boolean;
  v_hsn_missing boolean := false;
  v_commission_pct numeric;
  v_commission numeric;
  v_tech numeric;
  v_logistics numeric;
  v_fee_gst numeric;
  v_gateway_rate numeric := 0;
  v_gateway numeric := 0;
  v_gateway_gst numeric := 0;
  v_ship_to_boutique boolean;
  v_shipping_credit numeric;
  v_courier numeric;
  v_tcs numeric;
  v_tds_rate numeric;
  v_fy_sales numeric;
  v_fy_start date;
  v_tds numeric;
BEGIN
  SELECT * INTO vo FROM vendor_orders WHERE id = _vendor_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  -- Money already sent (or batched for sending) stays as it was.
  IF vo.rzp_transfer_id IS NOT NULL OR vo.payout_id IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO o FROM orders WHERE id = vo.order_id;
  r := rates_on(coalesce(o.created_at, now()));
  IF r.id IS NULL THEN RETURN; END IF;

  SELECT coalesce(k.gstin, v.gst_number), coalesce(k.pan, v.pan_number), k.business_constitution
  INTO v_gstin, v_pan, v_constitution
  FROM vendors v LEFT JOIN vendor_kyc k ON k.vendor_id = v.id
  WHERE v.id = vo.vendor_id;
  v_supply := CASE WHEN v_gstin IS NOT NULL AND left(v_gstin, 2) = gst_state_code(o.shipping_address->>'state')
                   THEN 'intra_state' ELSE 'inter_state' END;

  -- A part cancelled or back undelivered sells nothing; a returned piece
  -- (refund done) is no longer sold either.
  v_gone := vo.status IN ('cancelled', 'returned');
  -- Each line's amounts as its tax invoice states them (invoice_line_amounts),
  -- less the returned pieces' share exactly as their credit notes take it
  -- (cumulative rounding) - so product_value / goods_value always equal the
  -- invoice less its credit notes, to the paisa.
  FOR it IN
    SELECT a.*, oi.quantity
    FROM public.invoice_line_amounts(vo.id) a
    JOIN order_items oi ON oi.id = a.order_item_id
  LOOP
    v_kept := CASE WHEN v_gone THEN 0 ELSE greatest(it.quantity - public.returned_quantity(it.order_item_id), 0) END;
    v_net := it.line_total - public.cum_share(it.line_total, it.quantity - v_kept, it.quantity);
    v_taxable := it.taxable - public.cum_share(it.taxable, it.quantity - v_kept, it.quantity);
    IF it.hsn_missing THEN
      v_hsn_missing := true;
    END IF;
    v_goods := v_goods + v_net;
    v_product := v_product + v_taxable;
    v_gst := v_gst + (v_net - v_taxable);
    -- Courier & logistics: every piece that left the boutique - returned
    -- or back undelivered too (client, 10 Nov 2026); none when the part was
    -- cancelled before it went out.
    v_pieces := v_pieces + CASE WHEN v_gone AND NOT vo.logistics_kept THEN 0 ELSE coalesce(it.quantity, 0) END;
  END LOOP;

  -- The rate fixed when the order was placed (set_order_commission_rate):
  -- a later change to the boutique's commission or Founding status never
  -- changes an order already placed (user, 17 Dec 2026).
  v_commission_pct := vo.commission_rate;
  v_commission := round(v_product * v_commission_pct / 100, 2);
  v_tech := round(v_product * r.technology_fee_pct / 100, 2);
  -- Courier & logistics: a fixed charge per piece (client, 10 Nov 2026).
  v_logistics := round(v_pieces * coalesce(r.logistics_fee_per_piece, 0), 2);

  -- Courier: when AllBoutiqs bears it, the customer's shipping charge is
  -- AllBoutiqs' too; when charged to the boutique, the boutique gets the
  -- shipping charge and pays the courier cost (filled in once booked).
  v_ship_to_boutique := r.charge_courier_to_boutique;
  v_shipping_credit := CASE WHEN v_ship_to_boutique THEN coalesce(vo.shipping_cost, 0) ELSE 0 END;
  v_courier := CASE WHEN v_ship_to_boutique THEN coalesce(vo.courier_charge, 0) ELSE 0 END;

  -- AllBoutiqs' Payment Processing Service Fee (Seller Terms, Point 5): a %
  -- of what the customer paid online for this part - 2% (processing_fee_pct),
  -- 3% when paid by EMI (emi_processing_fee_pct: Razorpay's emi,
  -- cardless_emi or paylater, the checkout's "Pay in EMI"; known once the
  -- payment is verified, see recompute_fees_on_paid_via) - plus GST on the
  -- fee. Only the part paid online - not what the customer paid from their
  -- AllBoutiqs wallet, never on Cash on Delivery - and none on a part
  -- cancelled or back undelivered (returned pieces are already out of
  -- v_goods).
  IF o.payment_method = 'razorpay' AND NOT v_gone THEN
    v_gateway_rate := CASE WHEN lower(coalesce(o.paid_via, '')) IN ('emi', 'cardless_emi', 'paylater')
                           THEN r.emi_processing_fee_pct ELSE r.processing_fee_pct END;
    v_gateway := round((v_goods + coalesce(vo.shipping_cost, 0)) * v_gateway_rate / 100
                       * CASE WHEN coalesce(o.total, 0) > 0
                              THEN greatest(o.total - coalesce(o.wallet_amount, 0), 0) / o.total
                              ELSE 1 END, 2);
  END IF;
  v_gateway_gst := round(v_gateway * r.fee_gst_pct / 100, 2);

  -- GST on AllBoutiqs' fees: the processing fee's GST worked out on its own
  -- (gateway_fee_gst_amount) and added, so each can be shown separately and
  -- the two always add up to fee_gst_amount.
  v_fee_gst := round((v_commission + v_tech + v_logistics) * r.fee_gst_pct / 100, 2) + v_gateway_gst;

  v_tcs := round(v_product * r.gst_tcs_pct / 100, 2);

  -- Income-tax TDS (194-O): no PAN -> higher rate; individuals
  -- (proprietorships) and HUFs with PAN are free until their sales this
  -- financial year pass the limit; firms and companies from the first order.
  IF v_pan IS NULL THEN
    v_tds_rate := r.tds_no_pan_pct;
  ELSIF coalesce(v_constitution, 'proprietorship') IN ('proprietorship', 'huf') THEN
    v_fy_start := make_date(
      CASE WHEN extract(month FROM (coalesce(o.created_at, now()) AT TIME ZONE 'Asia/Kolkata')) >= 4
           THEN extract(year FROM (coalesce(o.created_at, now()) AT TIME ZONE 'Asia/Kolkata'))::int
           ELSE extract(year FROM (coalesce(o.created_at, now()) AT TIME ZONE 'Asia/Kolkata'))::int - 1 END, 4, 1);
    SELECT coalesce(sum(x.product_value), 0) INTO v_fy_sales
    FROM vendor_orders x JOIN orders xo ON xo.id = x.order_id
    WHERE x.vendor_id = vo.vendor_id AND x.id <> vo.id AND x.status <> 'cancelled'
      AND (xo.created_at AT TIME ZONE 'Asia/Kolkata')::date >= v_fy_start
      AND xo.created_at <= coalesce(o.created_at, now());
    v_tds_rate := CASE WHEN v_fy_sales + v_product > r.tds_individual_exempt_upto THEN r.tds_pct ELSE 0 END;
  ELSE
    v_tds_rate := r.tds_pct;
  END IF;
  v_tds := round(v_product * v_tds_rate / 100, 2);

  PERFORM set_config('app.vendor_order_fee_calc', 'on', true);
  UPDATE vendor_orders SET
    rates_effective_from = r.effective_from,
    goods_value = v_goods,
    product_value = v_product,
    goods_gst = v_gst,
    supply_type = v_supply,
    commission_rate = v_commission_pct,
    commission_amount = v_commission,
    tech_fee_rate = r.technology_fee_pct,
    tech_fee_amount = v_tech,
    logistics_fee_rate = coalesce(r.logistics_fee_per_piece, 0),
    logistics_fee_amount = v_logistics,
    fee_gst_rate = r.fee_gst_pct,
    fee_gst_amount = v_fee_gst,
    gateway_fee_rate = v_gateway_rate,
    gateway_fee_amount = v_gateway,
    gateway_fee_gst_amount = v_gateway_gst,
    shipping_to_boutique = v_ship_to_boutique,
    tcs_rate = r.gst_tcs_pct,
    tcs_amount = v_tcs,
    tds_rate = v_tds_rate,
    tds_amount = v_tds,
    hsn_missing = v_hsn_missing,
    net_payable = round(v_goods + v_shipping_credit - v_commission - v_tech - v_logistics - v_fee_gst - v_gateway
                        - v_courier
                        -- The customer paid the COD charge at checkout (Extra
                        -- list M): the boutique doesn't pay it as well.
                        - CASE WHEN coalesce(o.cod_charge, 0) > 0 THEN 0 ELSE coalesce(vo.cod_handling_charge, 0) END
                        - v_tcs - v_tds, 2),
    fees_computed_at = now()
  WHERE id = vo.id;
  PERFORM set_config('app.vendor_order_fee_calc', 'off', true);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Sarwari Couture's two prepaid parts of 1 Dec 2026 back to 0%
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT vo.id
    FROM public.vendor_orders vo
    WHERE vo.id IN ('9be2edcb-8663-4452-b024-4dc458a41402',  -- order DE42315F
                    '88aefc55-f93f-46e2-b3e0-5486db59da0c')  -- order 60C67FD4
      AND vo.commission_rate <> 0
      AND vo.payout_id IS NULL
      AND vo.rzp_transfer_id IS NULL
      AND vo.fee_invoice_id IS NULL
  LOOP
    UPDATE public.vendor_orders SET commission_rate = 0 WHERE id = r.id;
    PERFORM public.compute_vendor_order_fees(r.id);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'Commission set back to 0%% on % part(s)', n;
END;
$$;
