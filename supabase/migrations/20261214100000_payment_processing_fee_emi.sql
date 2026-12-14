-- Payment Processing Service Fee: 2% + GST online, 3% + GST on EMI
-- (client, 14 Dec 2026; Seller Terms Point 5 and the FAQ already say so).
--
-- Until now every online part paid one "payment gateway fee" of 2.36%
-- (platform_rates.payment_gateway_fee_pct, GST inside), EMI too, and it was
-- not on the AllBoutiqs fee invoice. Now, as the Seller Terms put it:
--
-- * It is AllBoutiqs' own Payment Processing Service Fee: 2% of what the
--   customer paid online for the boutique's part (platform_rates.
--   processing_fee_pct), 3% when the customer paid by EMI
--   (emi_processing_fee_pct) - Razorpay's method emi, cardless_emi or
--   paylater, the checkout's "Pay in EMI" choice (orders.paid_via). None on
--   Cash on Delivery or on what the customer paid from the AllBoutiqs wallet,
--   and none on cancelled parts or returned pieces (as before).
-- * 18% GST on the fee (fee_gst_pct), like every AllBoutiqs fee: kept in
--   vendor_orders.gateway_fee_gst_amount and inside fee_gst_amount, so the
--   payout still = goods - fees - GST on fees - taxes.
-- * Billed on the AllBoutiqs fee invoice with the other fees (its own line,
--   fee_invoices.processing_fee_amount), so the boutique can claim the GST.
-- * The EMI rate needs the payment's method, known only once the payment is
--   verified: the part's fees are worked out again when orders.paid_via is
--   set. That trigger's name sorts before announce_paid_online_order_trigger,
--   so the new-order alert's "Your payout" already has the EMI fee.
-- * Dated like every rate: a new rates version from today (IST) with 2% /
--   3%. Versions that started earlier get 2.36% / 1.18 = 2% for both, so an
--   order placed before today keeps what it was charged (2.36% in all, EMI
--   too) if its fees are ever worked out again.
-- * Parts priced before this keep gateway_fee_gst_amount NULL: their
--   gateway_fee_amount had its GST inside and is not on a fee invoice. Online
--   parts not yet paid out or fee-invoiced are worked out again below, so
--   their fee is billed the new way (same 2.36% in all).
-- * statement_lines gets processing_fee_gst, processing_fee_rate and paid_via
--   (at the end); money_checks checks the fee (rate x amount paid online),
--   its GST and that the fee invoice carries it.

-- ---------------------------------------------------------------------------
-- 1. The rates
-- ---------------------------------------------------------------------------

ALTER TABLE public.platform_rates
  ADD COLUMN IF NOT EXISTS processing_fee_pct numeric(5,2) NOT NULL DEFAULT 2
    CHECK (processing_fee_pct BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS emi_processing_fee_pct numeric(5,2) NOT NULL DEFAULT 3
    CHECK (emi_processing_fee_pct BETWEEN 0 AND 100);

COMMENT ON COLUMN public.platform_rates.processing_fee_pct IS
  'AllBoutiqs Payment Processing Service Fee, before GST (fee_gst_pct), on what the customer paid online - UPI, cards, net banking, wallets';
COMMENT ON COLUMN public.platform_rates.emi_processing_fee_pct IS
  'Payment Processing Service Fee, before GST, when the customer paid by EMI (Razorpay emi, cardless_emi, paylater)';
COMMENT ON COLUMN public.platform_rates.payment_gateway_fee_pct IS
  'Not used from 14 Dec 2026: the fee is processing_fee_pct / emi_processing_fee_pct + GST. Was the online fee with its GST inside (2.36).';

-- Versions already started: the fee they charged, without its GST, for
-- online and EMI alike. Filling the new columns only - protect_started_rates
-- refuses any edit of a started version, so it is off for this one statement.
ALTER TABLE public.platform_rates DISABLE TRIGGER protect_started_rates_trigger;
UPDATE public.platform_rates
SET processing_fee_pct = round(payment_gateway_fee_pct * 100 / (100 + fee_gst_pct), 2),
    emi_processing_fee_pct = round(payment_gateway_fee_pct * 100 / (100 + fee_gst_pct), 2)
WHERE effective_from < (now() AT TIME ZONE 'Asia/Kolkata')::date;
ALTER TABLE public.platform_rates ENABLE TRIGGER protect_started_rates_trigger;

-- From today (IST): 2% online, 3% EMI, everything else as the rates in force
-- (a version already starting today is updated: protect_started_rates lets
-- the service role through).
SELECT set_config('request.jwt.claim.role', 'service_role', true);
INSERT INTO public.platform_rates (
  effective_from, marketplace_commission_pct, technology_fee_pct, fee_gst_pct, fee_sac_code,
  payment_gateway_fee_pct, charge_courier_to_boutique, gst_tcs_pct, tds_pct, tds_no_pan_pct,
  tds_individual_exempt_upto, payout_hold_hours, payout_cutoff_weekday, payout_cutoff_time, payout_weekday,
  logistics_fee_per_piece, logistics_sac_code, processing_fee_pct, emi_processing_fee_pct, note
)
SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date, r.marketplace_commission_pct, r.technology_fee_pct, r.fee_gst_pct,
       r.fee_sac_code, r.payment_gateway_fee_pct, r.charge_courier_to_boutique, r.gst_tcs_pct, r.tds_pct,
       r.tds_no_pan_pct, r.tds_individual_exempt_upto, r.payout_hold_hours, r.payout_cutoff_weekday,
       r.payout_cutoff_time, r.payout_weekday, r.logistics_fee_per_piece, r.logistics_sac_code, 2, 3,
       'Payment Processing Service Fee: 2% online, 3% EMI, + 18% GST (client, 14 Dec 2026)'
FROM public.platform_rates r
WHERE r.effective_from <= (now() AT TIME ZONE 'Asia/Kolkata')::date
ORDER BY r.effective_from DESC
LIMIT 1
ON CONFLICT (effective_from) DO UPDATE SET processing_fee_pct = 2, emi_processing_fee_pct = 3;
SELECT set_config('request.jwt.claim.role', '', true);

-- ---------------------------------------------------------------------------
-- 2. On each boutique part, and on the fee invoice
-- ---------------------------------------------------------------------------

ALTER TABLE public.vendor_orders
  ADD COLUMN IF NOT EXISTS gateway_fee_gst_amount numeric(12,2);

COMMENT ON COLUMN public.vendor_orders.gateway_fee_rate IS
  'Payment Processing Service Fee %, before GST: processing_fee_pct online, emi_processing_fee_pct on EMI, 0 on COD. (Before 14 Dec 2026: the gateway fee % with GST inside.)';
COMMENT ON COLUMN public.vendor_orders.gateway_fee_amount IS
  'Payment Processing Service Fee, before GST, on what the customer paid online for this part. (Parts with gateway_fee_gst_amount NULL: the gateway fee with its GST inside.)';
COMMENT ON COLUMN public.vendor_orders.gateway_fee_gst_amount IS
  'GST (fee_gst_rate) on gateway_fee_amount - part of fee_gst_amount, billed on the fee invoice. NULL on parts priced before 14 Dec 2026 (GST inside gateway_fee_amount, not on a fee invoice).';

ALTER TABLE public.fee_invoices
  ADD COLUMN IF NOT EXISTS processing_fee_amount numeric(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.fee_invoices.processing_fee_amount IS
  'Payment Processing Service Fee on these orders, before GST (in taxable_value; its GST in the invoice GST).';

-- ---------------------------------------------------------------------------
-- 3. The fees of a part: as 20261110180000_paisa_exact, with the Payment
--    Processing Service Fee by method and its GST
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

  v_commission_pct := effective_commission_pct(vo.vendor_id, coalesce(o.created_at, now()));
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
-- 4. Worked out again once the payment's method is known
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.recompute_fees_on_paid_via()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.paid_via IS DISTINCT FROM OLD.paid_via THEN
    FOR r IN SELECT id FROM public.vendor_orders WHERE order_id = NEW.id LOOP
      PERFORM public.compute_vendor_order_fees(r.id);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.recompute_fees_on_paid_via() FROM public, anon, authenticated;

-- "adjust_..." runs before "announce_paid_online_order_trigger" (same
-- UPDATE, triggers fire by name), so the alert's payout has the EMI fee.
DROP TRIGGER IF EXISTS adjust_fees_on_paid_via_trigger ON public.orders;
CREATE TRIGGER adjust_fees_on_paid_via_trigger
  AFTER UPDATE OF paid_via ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.recompute_fees_on_paid_via();

-- ---------------------------------------------------------------------------
-- 5. Payout fields: as 20261201100000_boutique_confirms_own_order, plus the
--    new GST column
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.protect_vendor_order_payout_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_privileged_writer() OR current_setting('app.vendor_order_fee_calc', true) = 'on' THEN
    RETURN NEW;
  END IF;
  -- Delivery now releases real money automatically, so order status may
  -- only change through the courier webhook / server functions / admins -
  -- never directly from a boutique's session (no app screen does this).
  -- ...except the boutique's own Confirm (pending -> confirmed, client 27 Nov
  -- 2026): the one status change a member of the part's boutique makes.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'pending' AND NEW.status = 'confirmed'
              AND public.is_vendor_member(auth.uid(), OLD.vendor_id)
              AND NEW.vendor_id = OLD.vendor_id) THEN
    RAISE EXCEPTION 'Order status is updated by the courier and AllBoutiqs, not directly';
  END IF;
  NEW.payout_id := OLD.payout_id;
  NEW.payout_eligible_on := OLD.payout_eligible_on;
  NEW.delivered_at := OLD.delivered_at;
  NEW.due_notified_at := OLD.due_notified_at;
  NEW.payout_notified_at := OLD.payout_notified_at;
  NEW.rzp_transfer_id := OLD.rzp_transfer_id;
  NEW.rzp_transfer_kind := OLD.rzp_transfer_kind;
  NEW.rzp_transfer_status := OLD.rzp_transfer_status;
  NEW.rzp_transfer_amount := OLD.rzp_transfer_amount;
  NEW.rzp_reversed_amount := OLD.rzp_reversed_amount;
  NEW.rzp_transfer_error := OLD.rzp_transfer_error;
  NEW.rzp_released_at := OLD.rzp_released_at;
  NEW.rzp_settlement_id := OLD.rzp_settlement_id;
  NEW.rzp_settlement_utr := OLD.rzp_settlement_utr;
  NEW.rzp_settled_at := OLD.rzp_settled_at;
  NEW.subtotal := OLD.subtotal;
  NEW.shipping_cost := OLD.shipping_cost;
  NEW.net_payable := OLD.net_payable;
  NEW.commission_rate := OLD.commission_rate;
  NEW.commission_amount := OLD.commission_amount;
  NEW.rates_effective_from := OLD.rates_effective_from;
  NEW.goods_value := OLD.goods_value;
  NEW.product_value := OLD.product_value;
  NEW.goods_gst := OLD.goods_gst;
  NEW.supply_type := OLD.supply_type;
  NEW.tech_fee_rate := OLD.tech_fee_rate;
  NEW.tech_fee_amount := OLD.tech_fee_amount;
  NEW.fee_gst_rate := OLD.fee_gst_rate;
  NEW.fee_gst_amount := OLD.fee_gst_amount;
  NEW.gateway_fee_rate := OLD.gateway_fee_rate;
  NEW.gateway_fee_amount := OLD.gateway_fee_amount;
  NEW.gateway_fee_gst_amount := OLD.gateway_fee_gst_amount;
  NEW.shipping_to_boutique := OLD.shipping_to_boutique;
  NEW.courier_charge := OLD.courier_charge;
  NEW.cod_handling_charge := OLD.cod_handling_charge;
  NEW.cod_fee_amount := OLD.cod_fee_amount;
  NEW.cod_fee_gst_amount := OLD.cod_fee_gst_amount;
  NEW.logistics_fee_rate := OLD.logistics_fee_rate;
  NEW.logistics_fee_amount := OLD.logistics_fee_amount;
  NEW.logistics_kept := OLD.logistics_kept;
  NEW.tcs_rate := OLD.tcs_rate;
  NEW.tcs_amount := OLD.tcs_amount;
  NEW.tds_rate := OLD.tds_rate;
  NEW.tds_amount := OLD.tds_amount;
  NEW.hsn_missing := OLD.hsn_missing;
  NEW.fees_computed_at := OLD.fees_computed_at;
  NEW.fee_invoice_id := OLD.fee_invoice_id;
  NEW.cod_received_at := OLD.cod_received_at;
  NEW.cod_received_utr := OLD.cod_received_utr;
  NEW.cod_received_source := OLD.cod_received_source;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Fee invoices: as 20261110180000_paisa_exact, with the processing fee
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.generate_fee_invoices(_upto date DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_upto date := coalesce(_upto, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  b record;
  v_vendor record;
  v_gstin text;
  v_state text;
  v_intra boolean;
  v_taxable numeric;
  v_tax numeric;
  v_id uuid;
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can issue fee invoices';
  END IF;

  FOR b IN
    SELECT vo.vendor_id, vo.payout_eligible_on AS payout_date,
           array_agg(vo.id ORDER BY vo.delivered_at) AS ids, count(*) AS n,
           min((vo.delivered_at AT TIME ZONE 'Asia/Kolkata')::date) AS first_day,
           max((vo.delivered_at AT TIME ZONE 'Asia/Kolkata')::date) AS last_day,
           sum(vo.product_value) AS product_value, sum(vo.commission_amount) AS commission,
           sum(vo.tech_fee_amount) AS tech_fee, sum(vo.logistics_fee_amount) AS logistics,
           -- The Payment Processing Service Fee (its GST is in fee_gst); parts
           -- priced before 14 Dec 2026 (GST NULL) had a gateway fee that
           -- isn't billed here.
           sum(vo.gateway_fee_amount) FILTER (WHERE vo.gateway_fee_gst_amount IS NOT NULL) AS processing,
           max(vo.fee_gst_rate) AS gst_rate, sum(vo.fee_gst_amount) AS fee_gst,
           bool_or(vo.commission_rate = 0) AS waived
    FROM vendor_orders vo
    WHERE (vo.status = 'delivered' OR (vo.status IN ('cancelled', 'returned') AND vo.logistics_kept))
      AND vo.fee_invoice_id IS NULL
      AND vo.payout_eligible_on IS NOT NULL AND vo.payout_eligible_on <= v_upto
      -- Settled first: no open return, cash in - its fees are final.
      AND (vo.payout_id IS NOT NULL OR public.vendor_order_payout_blocker(vo.id) IS NULL)
    GROUP BY vo.vendor_id, vo.payout_eligible_on
  LOOP
    v_taxable := round(coalesce(b.commission, 0) + coalesce(b.tech_fee, 0) + coalesce(b.logistics, 0)
                       + coalesce(b.processing, 0), 2);
    IF v_taxable <= 0 THEN CONTINUE; END IF;

    SELECT v.name, v.address, v.pan_number, v.gst_number, k.legal_business_name, k.gstin, k.pan
    INTO v_vendor
    FROM vendors v LEFT JOIN vendor_kyc k ON k.vendor_id = v.id WHERE v.id = b.vendor_id;
    v_gstin := coalesce(v_vendor.gstin, v_vendor.gst_number);
    v_state := coalesce(left(v_gstin, 2), gst_state_code(v_vendor.address->>'state'));
    v_intra := v_state = '24';
    -- The GST each order's payout was charged, added up - so the invoice
    -- (the boutique's input tax credit) equals what was deducted, to the paisa.
    v_tax := round(coalesce(b.fee_gst, 0), 2);

    INSERT INTO fee_invoices (
      invoice_number, vendor_id, payout_date, period_start, period_end,
      supplier_name, supplier_gstin, supplier_cin, supplier_state_code,
      recipient_name, recipient_legal_name, recipient_gstin, recipient_pan, recipient_address, recipient_state_code,
      supply_type, sac_code, order_count, product_value, commission_amount, tech_fee_amount,
      logistics_fee_amount, logistics_sac_code, processing_fee_amount, taxable_value,
      gst_rate, cgst_amount, sgst_amount, igst_amount, total, founding_waiver, vendor_order_ids
    ) VALUES (
      next_fee_invoice_number(now()), b.vendor_id, b.payout_date, b.first_day, b.last_day,
      'AllBoutiqs Private Limited', '24ABGCA7307J1ZP', 'U47912GJ2026PTC183684', '24',
      v_vendor.name, coalesce(v_vendor.legal_business_name, v_vendor.name), v_gstin,
      coalesce(v_vendor.pan, v_vendor.pan_number), v_vendor.address, v_state,
      CASE WHEN v_intra THEN 'intra_state' ELSE 'inter_state' END,
      (rates_on(now())).fee_sac_code, b.n, round(b.product_value, 2), round(b.commission, 2), round(b.tech_fee, 2),
      round(coalesce(b.logistics, 0), 2), (rates_on(now())).logistics_sac_code, round(coalesce(b.processing, 0), 2), v_taxable,
      coalesce(b.gst_rate, 18),
      CASE WHEN v_intra THEN round(v_tax / 2, 2) ELSE 0 END,
      CASE WHEN v_intra THEN v_tax - round(v_tax / 2, 2) ELSE 0 END,
      CASE WHEN v_intra THEN 0 ELSE v_tax END,
      v_taxable + v_tax, coalesce(b.waived, false), b.ids
    )
    RETURNING id INTO v_id;

    UPDATE vendor_orders SET fee_invoice_id = v_id WHERE id = ANY (b.ids);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Statement lines: as 20261128130000_statement_payout_week, plus
--    processing_fee_gst, processing_fee_rate and paid_via at the end. The
--    return type changes, so the function is dropped and created again.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.statement_lines(uuid, date, date, date);

CREATE FUNCTION public.statement_lines(_vendor_id uuid, _from date, _to date, _payout_day date DEFAULT NULL)
 RETURNS TABLE(vendor_id uuid, boutique_code text, boutique_name text, vendor_order_id uuid, order_number text, order_date date, delivered_on date, status text, payment_method text, supply_type text, goods_value numeric, product_value numeric, gst numeric, commission numeric, tech_fee numeric, fee_gst numeric, gateway_fee numeric, courier numeric, cod_charge numeric, refunded numeric, net_taxable numeric, tcs_rate numeric, tcs_cgst numeric, tcs_sgst numeric, tcs_igst numeric, tds_rate numeric, tds numeric, net_payout numeric, payout_status text, payment_date date, utr text, fee_invoice_number text, discount numeric, shipping_credit numeric, returned_value numeric, processing_fee_gst numeric, processing_fee_rate numeric, paid_via text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin')
     AND NOT (_vendor_id IS NOT NULL AND public.is_vendor_member(auth.uid(), _vendor_id))
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'You can only download your own statement';
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT vo.*, o.created_at AS order_created, o.payment_method AS pay_method, o.cod_charge AS customer_cod,
           o.paid_via AS pay_via,
           v.boutique_code AS bcode, v.name AS bname,
           vp.paid_at AS manual_paid_at, vp.payment_reference AS manual_utr,
           fi.invoice_number AS fee_inv,
           -- This boutique's share of the coupon: what checkout recorded on
           -- its lines, or (older orders) the order's discount by value.
           coalesce(
             (SELECT CASE WHEN bool_or(oi.discount_amount IS NOT NULL) THEN sum(coalesce(oi.discount_amount, 0)) END
              FROM order_items oi WHERE oi.vendor_order_id = vo.id),
             CASE WHEN coalesce(o.subtotal, 0) > 0 THEN round(coalesce(o.discount_amount, 0) * vo.subtotal / o.subtotal, 2) ELSE 0 END
           ) AS disc_share,
           -- Taxable value of the pieces returned (refund done), as their
           -- credit notes take it - already out of product_value.
           (SELECT coalesce(sum(public.cum_share(a.taxable, least(public.returned_quantity(a.order_item_id), oi.quantity), oi.quantity)), 0)
              FROM public.invoice_line_amounts(vo.id) a
              JOIN order_items oi ON oi.id = a.order_item_id) AS returned_taxable
    FROM vendor_orders vo
    JOIN orders o ON o.id = vo.order_id
    JOIN vendors v ON v.id = vo.vendor_id
    LEFT JOIN vendor_payouts vp ON vp.id = vo.payout_id
    LEFT JOIN fee_invoices fi ON fi.id = vo.fee_invoice_id
    WHERE (_vendor_id IS NULL OR vo.vendor_id = _vendor_id)
      AND CASE WHEN _payout_day IS NULL
               THEN (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
               ELSE coalesce(vp.payout_date, vo.payout_eligible_on) BETWEEN _payout_day AND _payout_day + 6
          END
      AND public.order_is_placed(o.payment_method, o.payment_status)
  ),
  -- What the customer is given back for each boutique order, before any
  -- refund charge (wherever it went - bank, card or wallet): a cancelled
  -- paid part in full (order_cancellations.refund_amount), and each
  -- completed return's items at their own amounts.
  cancel_refunds AS (
    SELECT oc.vendor_order_id AS vo_id, sum(coalesce(oc.refund_amount, 0)) AS amt
    FROM order_cancellations oc
    WHERE oc.vendor_order_id IN (SELECT id FROM base)
    GROUP BY oc.vendor_order_id
  ),
  return_refunds AS (
    SELECT oi.vendor_order_id AS vo_id,
           sum(coalesce((elem->>'amount')::numeric, (elem->>'price')::numeric * coalesce((elem->>'quantity')::int, oi.quantity))) AS amt
    FROM return_requests rr
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(rr.items, '[]'::jsonb)) AS elem
    JOIN order_items oi ON oi.id = (elem->>'order_item_id')::uuid
    WHERE rr.request_type = 'return' AND rr.status = 'completed' AND oi.vendor_order_id IN (SELECT id FROM base)
    GROUP BY oi.vendor_order_id
  ),
  calc AS (
    SELECT b.*,
           round(coalesce(cr.amt, 0) + coalesce(rf.amt, 0), 2) AS refunded_amt,
           (b.status IN ('cancelled', 'returned')) AS is_cancelled
    FROM base b
    LEFT JOIN cancel_refunds cr ON cr.vo_id = b.id
    LEFT JOIN return_refunds rf ON rf.vo_id = b.id
  ),
  taxed AS (
    -- product_value is already after returned pieces (and 0 when cancelled).
    SELECT c.*, CASE WHEN c.is_cancelled THEN 0 ELSE c.product_value END AS net_tax
    FROM calc c
  )
  SELECT t.vendor_id, t.bcode, t.bname, t.id,
         '#' || upper(left(t.order_id::text, 8)),
         (t.order_created AT TIME ZONE 'Asia/Kolkata')::date,
         (t.delivered_at AT TIME ZONE 'Asia/Kolkata')::date,
         t.status, t.pay_method, t.supply_type,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.goods_value END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.product_value END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.goods_gst END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.commission_amount END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.tech_fee_amount END,
         CASE WHEN t.is_cancelled AND NOT t.logistics_kept THEN 0 ELSE t.fee_gst_amount END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.gateway_fee_amount END,
         t.courier_charge + CASE WHEN t.is_cancelled AND NOT t.logistics_kept THEN 0 ELSE t.logistics_fee_amount END,
         CASE WHEN coalesce(t.customer_cod, 0) > 0 THEN 0 ELSE t.cod_handling_charge END,
         t.refunded_amt, t.net_tax,
         t.tcs_rate,
         CASE WHEN t.supply_type = 'intra_state' THEN round(t.net_tax * t.tcs_rate / 200, 2) ELSE 0 END,
         CASE WHEN t.supply_type = 'intra_state' THEN round(t.net_tax * t.tcs_rate / 100, 2) - round(t.net_tax * t.tcs_rate / 200, 2) ELSE 0 END,
         CASE WHEN t.supply_type = 'intra_state' THEN 0 ELSE round(t.net_tax * t.tcs_rate / 100, 2) END,
         t.tds_rate,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.tds_amount END,
         CASE WHEN t.is_cancelled AND NOT t.logistics_kept THEN 0 ELSE t.net_payable END,
         CASE WHEN coalesce(t.rzp_settled_at, t.manual_paid_at) IS NOT NULL THEN 'paid'
              WHEN t.rzp_transfer_status = 'released' THEN 'sent'
              ELSE 'pending' END,
         (coalesce(t.rzp_settled_at, t.manual_paid_at) AT TIME ZONE 'Asia/Kolkata')::date,
         coalesce(t.rzp_settlement_utr, t.manual_utr),
         t.fee_inv,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.disc_share END,
         CASE WHEN t.is_cancelled OR NOT t.shipping_to_boutique THEN 0 ELSE coalesce(t.shipping_cost, 0) END,
         CASE WHEN t.is_cancelled THEN 0 ELSE t.returned_taxable END,
         -- The Payment Processing Service Fee's GST (inside fee_gst; 0 on
         -- parts priced before 14 Dec 2026, whose gateway_fee had it inside),
         -- its rate before GST, and how the customer paid (upi, card, emi...).
         CASE WHEN t.is_cancelled THEN 0 ELSE coalesce(t.gateway_fee_gst_amount, 0) END,
         t.gateway_fee_rate,
         t.pay_via
  FROM taxed t
  ORDER BY t.order_created, t.bname;
END;
$function$;
REVOKE ALL ON FUNCTION public.statement_lines(uuid, date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.statement_lines(uuid, date, date, date) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Money checks: as 20261208210000_every_placed_order_invoiced, with the
--    processing fee
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.money_checks(_vendor_id uuid, _from date, _to date, _payout_day date DEFAULT NULL)
RETURNS TABLE (check_name text, boutique_name text, reference text, expected numeric, actual numeric, difference numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin')
     AND NOT (_vendor_id IS NOT NULL AND public.is_vendor_member(auth.uid(), _vendor_id))
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'You can only check your own figures';
  END IF;

  RETURN QUERY
  WITH parts AS (
    SELECT vo.*, v.name AS bname, '#' || upper(left(vo.order_id::text, 8)) AS ref, o.payment_method AS pay, o.cod_charge AS customer_cod,
           o.paid_via AS pay_via, o.total AS order_total, o.wallet_amount AS order_wallet, o.created_at AS order_created
    FROM vendor_orders vo JOIN orders o ON o.id = vo.order_id JOIN vendors v ON v.id = vo.vendor_id
    LEFT JOIN vendor_payouts vp ON vp.id = vo.payout_id
    WHERE (_vendor_id IS NULL OR vo.vendor_id = _vendor_id)
      AND CASE WHEN _payout_day IS NULL
               THEN (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
               ELSE coalesce(vp.payout_date, vo.payout_eligible_on) BETWEEN _payout_day AND _payout_day + 6
          END
      AND public.order_is_placed(o.payment_method, o.payment_status)
  ),
  inv AS (
    SELECT i.vendor_order_id AS vo_id,
           sum(il.taxable_value) FILTER (WHERE il.order_item_id IS NOT NULL) AS taxable,
           sum(il.total) FILTER (WHERE il.order_item_id IS NOT NULL) AS total
    FROM invoices i JOIN invoice_lines il ON il.invoice_id = i.id
    WHERE i.vendor_order_id IN (SELECT id FROM parts)
    GROUP BY i.vendor_order_id
  ),
  cn AS (
    SELECT c.vendor_order_id AS vo_id,
           coalesce(sum(cl.taxable_value) FILTER (WHERE cl.order_item_id IS NOT NULL), 0) AS taxable,
           coalesce(sum(cl.total) FILTER (WHERE cl.order_item_id IS NOT NULL), 0) AS total
    FROM credit_notes c JOIN credit_note_lines cl ON cl.credit_note_id = c.id
    WHERE c.vendor_order_id IN (SELECT id FROM parts)
    GROUP BY c.vendor_order_id
  ),
  tcs AS (
    SELECT t.vendor_order_id AS vo_id, sum(t.tcs_cgst + t.tcs_sgst + t.tcs_igst) AS amt
    FROM public.tcs_document_lines(_vendor_id, '2000-01-01', '2999-12-31') t
    WHERE t.vendor_order_id IN (SELECT id FROM parts)
    GROUP BY t.vendor_order_id
  ),
  checks(check_name, boutique_name, reference, expected, actual) AS (
  -- 1. Each part: goods - every deduction = payout.
  SELECT 'Payout = goods - fees - taxes'::text, p.bname, p.ref,
         round(p.goods_value + CASE WHEN p.shipping_to_boutique THEN coalesce(p.shipping_cost, 0) ELSE 0 END
               - p.commission_amount - p.tech_fee_amount - p.logistics_fee_amount - p.fee_gst_amount - p.gateway_fee_amount
               - CASE WHEN p.shipping_to_boutique THEN p.courier_charge ELSE 0 END
               - CASE WHEN coalesce(p.customer_cod, 0) > 0 THEN 0 ELSE p.cod_handling_charge END
               - p.tcs_amount - p.tds_amount, 2),
         p.net_payable
  FROM parts p
  UNION ALL
  -- 2. Fee GST on each part = 18% of its fees (the processing fee's GST
  -- worked out on its own and added; parts priced before 14 Dec 2026 have
  -- none here - their gateway fee had its GST inside).
  SELECT 'Fee GST = rate x fees', p.bname, p.ref,
         round((p.commission_amount + p.tech_fee_amount + p.logistics_fee_amount) * p.fee_gst_rate / 100, 2)
           + coalesce(p.gateway_fee_gst_amount, 0),
         p.fee_gst_amount
  FROM parts p
  UNION ALL
  -- 2a. Payment Processing Service Fee rate = the order date's online rate,
  -- or its EMI rate when the customer paid by EMI; 0 on Cash on Delivery,
  -- wallet-only orders and parts cancelled or back undelivered.
  SELECT 'Processing fee rate = online / EMI rate', p.bname, p.ref,
         CASE WHEN p.pay <> 'razorpay' OR p.status IN ('cancelled', 'returned') THEN 0
              WHEN lower(coalesce(p.pay_via, '')) IN ('emi', 'cardless_emi', 'paylater')
              THEN (public.rates_on(p.order_created)).emi_processing_fee_pct
              ELSE (public.rates_on(p.order_created)).processing_fee_pct END,
         p.gateway_fee_rate
  FROM parts p
  WHERE p.gateway_fee_gst_amount IS NOT NULL
  UNION ALL
  -- 2b. Processing fee = rate x what the customer paid online for the part.
  SELECT 'Processing fee = rate x amount paid online', p.bname, p.ref,
         round((p.goods_value + coalesce(p.shipping_cost, 0)) * p.gateway_fee_rate / 100
               * CASE WHEN coalesce(p.order_total, 0) > 0
                      THEN greatest(p.order_total - coalesce(p.order_wallet, 0), 0) / p.order_total
                      ELSE 1 END, 2),
         p.gateway_fee_amount
  FROM parts p
  WHERE p.gateway_fee_gst_amount IS NOT NULL
  UNION ALL
  -- 2c. GST on the processing fee = 18% of it.
  SELECT 'Processing fee GST = rate x processing fee', p.bname, p.ref,
         round(p.gateway_fee_amount * p.fee_gst_rate / 100, 2), p.gateway_fee_gst_amount
  FROM parts p
  WHERE p.gateway_fee_gst_amount IS NOT NULL
  UNION ALL
  -- 3/4. Sale after returns = tax invoice - credit notes: every invoiced
  -- part, and every part not cancelled (invoiced when placed, 20261208150000)
  -- - one with no invoice shows its whole value as the difference.
  SELECT 'Taxable value = invoice - credit notes', p.bname, p.ref, coalesce(i.taxable, 0) - coalesce(c.taxable, 0), p.product_value
  FROM parts p LEFT JOIN inv i ON i.vo_id = p.id LEFT JOIN cn c ON c.vo_id = p.id
  WHERE i.vo_id IS NOT NULL OR p.status NOT IN ('cancelled', 'qc_failed')
  UNION ALL
  SELECT 'Goods value = invoice - credit notes', p.bname, p.ref, coalesce(i.total, 0) - coalesce(c.total, 0), p.goods_value
  FROM parts p LEFT JOIN inv i ON i.vo_id = p.id LEFT JOIN cn c ON c.vo_id = p.id
  WHERE i.vo_id IS NOT NULL OR p.status NOT IN ('cancelled', 'qc_failed')
  UNION ALL
  -- 5. TCS filed on the documents = TCS deducted from the payout.
  SELECT 'TCS on documents = TCS deducted', p.bname, p.ref, t.amt, p.tcs_amount
  FROM parts p JOIN tcs t ON t.vo_id = p.id
  UNION ALL
  -- 6. TCS deducted = rate x taxable value.
  SELECT 'TCS = rate x taxable value', p.bname, p.ref, round(p.product_value * p.tcs_rate / 100, 2), p.tcs_amount
  FROM parts p
  UNION ALL
  -- 7. Fee invoices: taxable and GST = their orders'.
  SELECT 'Fee invoice taxable = its orders'' fees', v.name, f.invoice_number,
         (SELECT coalesce(sum(vo.commission_amount + vo.tech_fee_amount + vo.logistics_fee_amount
                              + CASE WHEN vo.gateway_fee_gst_amount IS NOT NULL THEN vo.gateway_fee_amount ELSE 0 END), 0)
          FROM vendor_orders vo WHERE vo.fee_invoice_id = f.id), f.taxable_value
  FROM fee_invoices f JOIN vendors v ON v.id = f.vendor_id
  WHERE (_vendor_id IS NULL OR f.vendor_id = _vendor_id) AND (f.issued_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
  UNION ALL
  SELECT 'Fee invoice GST = GST deducted', v.name, f.invoice_number,
         (SELECT coalesce(sum(vo.fee_gst_amount), 0) FROM vendor_orders vo WHERE vo.fee_invoice_id = f.id),
         f.cgst_amount + f.sgst_amount + f.igst_amount
  FROM fee_invoices f JOIN vendors v ON v.id = f.vendor_id
  WHERE (_vendor_id IS NULL OR f.vendor_id = _vendor_id) AND (f.issued_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
  UNION ALL
  -- 8. Payouts: the transfer = its orders' payouts.
  SELECT 'Payout transfer = its orders', v.name, coalesce(vp.payment_reference, vp.payout_date::text),
         (SELECT coalesce(sum(vo.net_payable - coalesce(vo.rzp_reversed_amount, 0)), 0) FROM vendor_orders vo WHERE vo.payout_id = vp.id),
         vp.net_payable
  FROM vendor_payouts vp JOIN vendors v ON v.id = vp.vendor_id
  WHERE (_vendor_id IS NULL OR vp.vendor_id = _vendor_id)
    AND CASE WHEN _payout_day IS NULL THEN vp.payout_date BETWEEN _from AND _to
             ELSE vp.payout_date BETWEEN _payout_day AND _payout_day + 6 END
  UNION ALL
  -- 9. Completed returns: refund = its credit notes.
  SELECT 'Return refund = its credit notes', max(v.name), max('#' || upper(left(rr.order_id::text, 8))),
         (SELECT coalesce(sum(c.total), 0) FROM credit_notes c WHERE c.return_request_id = rr.id),
         sum(coalesce((e->>'amount')::numeric, (e->>'price')::numeric * coalesce((e->>'quantity')::int, 1)))
  FROM return_requests rr
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(rr.items, '[]'::jsonb)) e
  JOIN order_items oi ON oi.id::text = e->>'order_item_id'
  JOIN vendor_orders rvo ON rvo.id = oi.vendor_order_id
  JOIN vendors v ON v.id = rvo.vendor_id
  WHERE rr.request_type = 'return' AND rr.status = 'completed'
    AND (_vendor_id IS NULL OR rvo.vendor_id = _vendor_id)
    AND (rr.updated_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
    AND EXISTS (SELECT 1 FROM invoices i WHERE i.vendor_order_id = oi.vendor_order_id)
  GROUP BY rr.id
  UNION ALL
  -- 10. AllBoutiqs' own invoice (COD fee, shipping) - its credit note = what
  -- the customer pays AllBoutiqs: nothing once the part is cancelled.
  SELECT 'AllBoutiqs invoice - credit note = COD fee + shipping due', p.bname, pi.invoice_number,
         CASE WHEN p.status = 'cancelled' THEN 0 ELSE pi.total END,
         pi.total - coalesce((SELECT sum(c.total) FROM platform_credit_notes c WHERE c.platform_invoice_id = pi.id), 0)
  FROM parts p JOIN platform_invoices pi ON pi.vendor_order_id = p.id
  )
  SELECT c.check_name, c.boutique_name, c.reference, c.expected, c.actual, round(c.actual - c.expected, 2)
  FROM checks c;
END;
$function$;

REVOKE ALL ON FUNCTION public.money_checks(uuid, date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.money_checks(uuid, date, date, date) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Online parts not paid out or fee-invoiced yet: worked out again, so
--    their processing fee is billed the new way. Orders placed before today
--    keep 2% + GST (the 2.36% they had); only the fee, its GST and the
--    payout's paisa of rounding should move - anything else is reported.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  r record;
  b public.vendor_orders;
  a public.vendor_orders;
  v_n integer := 0;
BEGIN
  FOR r IN
    SELECT vo.id
    FROM public.vendor_orders vo JOIN public.orders o ON o.id = vo.order_id
    WHERE o.payment_method = 'razorpay'
      AND vo.payout_id IS NULL AND vo.rzp_transfer_id IS NULL AND vo.fee_invoice_id IS NULL
  LOOP
    SELECT * INTO b FROM public.vendor_orders WHERE id = r.id;
    PERFORM public.compute_vendor_order_fees(r.id);
    SELECT * INTO a FROM public.vendor_orders WHERE id = r.id;
    v_n := v_n + 1;
    IF (a.goods_value, a.product_value, a.commission_amount, a.tech_fee_amount, a.logistics_fee_amount, a.tcs_amount, a.tds_amount)
       IS DISTINCT FROM
       (b.goods_value, b.product_value, b.commission_amount, b.tech_fee_amount, b.logistics_fee_amount, b.tcs_amount, b.tds_amount) THEN
      RAISE NOTICE 'Part % changed more than its processing fee: payout % -> %', r.id, b.net_payable, a.net_payable;
    END IF;
  END LOOP;
  RAISE NOTICE '% online parts worked out again', v_n;
END $$;
