-- Admin > Payments > Money summary: the GST in the Payment Processing
-- Service Fee and in the customer's Cash on Delivery charge is held for the
-- government, not AllBoutiqs' earning (client check, 14 Dec 2026: "Taxes
-- held" had only the GST on commission, technology fee and courier, while
-- the processing fee and the COD charge counted in full, GST and all).
--
-- admin_money_summary as 20261208190000_admin_money_summary, with:
-- * boutiques.fee_gst: GST on commission, technology fee and courier &
--   logistics only;
-- * boutiques.gateway_fee: the processing fee before GST, and
--   boutiques.gateway_fee_gst its GST (parts priced before 14 Dec 2026 had
--   the GST inside gateway_fee_amount: split at fee_gst_rate);
-- * customer.cod_charge: before GST, and customer.cod_charge_gst its GST.
-- Everything else as it was; the page adds the two GST figures to "Taxes
-- held" (src/lib/moneySummary.ts), so the money check still balances.

CREATE OR REPLACE FUNCTION public.admin_money_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only AllBoutiqs admins can see the money summary' USING ERRCODE = '42501';
  END IF;

  WITH
  -- Card / UPI through Razorpay. A refunded payment was still charged, and
  -- Razorpay keeps its fee on it.
  card AS (
    SELECT
      coalesce(sum(amount) FILTER (WHERE payment_status IN ('paid', 'refunded', 'partially_refunded')), 0) AS charged,
      count(*) FILTER (WHERE payment_status IN ('paid', 'refunded', 'partially_refunded')) AS charged_n,
      coalesce(sum(amount) FILTER (WHERE payment_status = 'failed'), 0) AS failed,
      count(*) FILTER (WHERE payment_status = 'failed') AS failed_n,
      coalesce(sum(gateway_fee) FILTER (WHERE payment_status IN ('paid', 'partially_refunded')), 0) AS fee_kept,
      coalesce(sum(gateway_tax) FILTER (WHERE payment_status IN ('paid', 'partially_refunded')), 0) AS fee_kept_gst,
      count(*) FILTER (WHERE payment_status IN ('paid', 'partially_refunded') AND gateway_fee IS NOT NULL) AS fee_kept_n,
      coalesce(sum(gateway_fee) FILTER (WHERE payment_status = 'refunded'), 0) AS fee_refunded,
      coalesce(sum(gateway_tax) FILTER (WHERE payment_status = 'refunded'), 0) AS fee_refunded_gst,
      count(*) FILTER (WHERE payment_status = 'refunded' AND gateway_fee IS NOT NULL) AS fee_refunded_n,
      count(*) FILTER (WHERE payment_status IN ('paid', 'refunded', 'partially_refunded') AND gateway_fee IS NULL) AS fee_missing_n
    FROM payments
    WHERE payment_method = 'razorpay'
  ),
  card_refunds AS (
    SELECT
      coalesce(sum(amount) FILTER (WHERE status = 'processed'), 0) AS done,
      count(*) FILTER (WHERE status = 'processed') AS done_n,
      coalesce(sum(amount) FILTER (WHERE status IN ('initiated', 'processing')), 0) AS open,
      count(*) FILTER (WHERE status IN ('initiated', 'processing')) AS open_n,
      coalesce(sum(amount) FILTER (WHERE status = 'failed'), 0) AS failed,
      count(*) FILTER (WHERE status = 'failed') AS failed_n
    FROM refunds
  ),
  wallet AS (
    SELECT
      coalesce(-sum(amount) FILTER (WHERE kind = 'order_payment'), 0) AS used,
      count(DISTINCT order_id) FILTER (WHERE kind = 'order_payment') AS used_n,
      coalesce(sum(amount) FILTER (WHERE kind = 'order_payment_released'), 0) AS released,
      coalesce(sum(amount) FILTER (WHERE kind = 'cancellation_refund'), 0) AS cancel_refund,
      count(*) FILTER (WHERE kind = 'cancellation_refund') AS cancel_refund_n,
      coalesce(sum(amount) FILTER (WHERE kind = 'return_refund'), 0) AS return_refund,
      count(*) FILTER (WHERE kind = 'return_refund') AS return_refund_n,
      coalesce(sum(amount) FILTER (WHERE kind = 'adjustment'), 0) AS adjustment,
      count(*) FILTER (WHERE kind = 'adjustment') AS adjustment_n,
      coalesce(sum(amount), 0) AS balance
    FROM wallet_transactions
  ),
  -- Cash on Delivery: paid once the courier has sent the cash on.
  cod AS (
    SELECT
      coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'paid'), 0) AS collected,
      count(*) FILTER (WHERE p.payment_status = 'paid') AS collected_n,
      coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'pending' AND o.order_status = 'delivered'), 0) AS with_courier,
      count(*) FILTER (WHERE p.payment_status = 'pending' AND o.order_status = 'delivered') AS with_courier_n,
      coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'pending' AND o.order_status NOT IN ('delivered', 'cancelled')), 0) AS on_way,
      count(*) FILTER (WHERE p.payment_status = 'pending' AND o.order_status NOT IN ('delivered', 'cancelled')) AS on_way_n,
      coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'pending' AND o.order_status = 'cancelled'), 0) AS cancelled,
      count(*) FILTER (WHERE p.payment_status = 'pending' AND o.order_status = 'cancelled') AS cancelled_n
    FROM payments p
    JOIN orders o ON o.id = p.order_id
    WHERE p.payment_method = 'cod'
  ),
  -- A Cash on Delivery return is refunded by a bank transfer done by hand,
  -- less the refund charge (marked Completed once sent).
  bank AS (
    SELECT
      coalesce(sum(rr.refund_amount - coalesce(rr.refund_fee, 0) - coalesce(rr.refund_fee_gst, 0))
               FILTER (WHERE rr.status = 'completed'), 0) AS done,
      count(*) FILTER (WHERE rr.status = 'completed') AS done_n,
      coalesce(sum(rr.refund_amount) FILTER (WHERE rr.status NOT IN ('completed', 'rejected', 'cancelled')), 0) AS open,
      count(*) FILTER (WHERE rr.status NOT IN ('completed', 'rejected', 'cancelled')) AS open_n
    FROM return_requests rr
    JOIN orders o ON o.id = rr.order_id
    WHERE rr.request_type = 'return'
      AND o.payment_method <> 'wallet'
      AND coalesce(rr.refund_method, CASE WHEN o.payment_method = 'cod' THEN 'bank' ELSE 'original' END) = 'bank'
  ),
  -- The refund charge kept from the customer (cancellations and returns).
  refund_charge AS (
    SELECT
      (SELECT coalesce(sum(refund_fee), 0) FROM order_cancellations)
        + (SELECT coalesce(sum(refund_fee), 0) FROM return_requests) AS fee,
      (SELECT coalesce(sum(refund_fee_gst), 0) FROM order_cancellations)
        + (SELECT coalesce(sum(refund_fee_gst), 0) FROM return_requests) AS gst,
      (SELECT count(*) FROM order_cancellations WHERE coalesce(refund_fee, 0) + coalesce(refund_fee_gst, 0) > 0)
        + (SELECT count(*) FROM return_requests WHERE coalesce(refund_fee, 0) + coalesce(refund_fee_gst, 0) > 0) AS n
  ),
  courier_rows AS (
    SELECT shipment_type, count(*) AS n, coalesce(sum(courier_cost), 0) AS cost, coalesce(sum(cod_charge), 0) AS cod_charge
    FROM shipments
    GROUP BY shipment_type
  ),
  courier AS (
    SELECT
      coalesce(sum(cost), 0) AS cost,
      coalesce(sum(cod_charge), 0) AS cod_charge,
      coalesce(sum(n), 0) AS n,
      coalesce(jsonb_agg(jsonb_build_object('type', shipment_type, 'n', n, 'cost', cost, 'cod_charge', cod_charge)
                         ORDER BY cost DESC, shipment_type), '[]'::jsonb) AS by_type
    FROM courier_rows
  ),
  settled AS (
    SELECT coalesce(sum(amount), 0) AS amount, count(*) AS n,
           coalesce(sum(fees), 0) AS fees, coalesce(sum(tax), 0) AS tax
    FROM settlements
  ),
  parts AS (
    SELECT vo.*, o.payment_method AS o_method, coalesce(o.cod_charge, 0) AS o_cod_charge
    FROM vendor_orders vo
    JOIN orders o ON o.id = vo.order_id
    WHERE (vo.status NOT IN ('cancelled', 'returned')
           AND (o.payment_method = 'cod' OR o.payment_status IN ('paid', 'partially_refunded', 'refunded')))
       OR (vo.status IN ('cancelled', 'returned') AND vo.logistics_kept)
  ),
  boutique AS (
    SELECT
      count(*) AS parts_n,
      coalesce(sum(coalesce(goods_value, subtotal)), 0) AS sales,
      coalesce(sum(CASE WHEN shipping_to_boutique THEN coalesce(shipping_cost, 0) ELSE 0 END), 0) AS shipping_credit,
      coalesce(sum(commission_amount), 0) AS commission,
      coalesce(sum(tech_fee_amount), 0) AS tech_fee,
      coalesce(sum(logistics_fee_amount), 0) AS logistics_fee,
      -- GST on the commission, technology fee and courier & logistics
      -- charge (fee_gst_amount less the processing fee's own GST).
      coalesce(sum(fee_gst_amount - coalesce(gateway_fee_gst_amount, 0)), 0) AS fee_gst,
      -- The Payment Processing Service Fee before GST, and its GST. Parts
      -- priced before 14 Dec 2026 (gateway_fee_gst_amount NULL) had it with
      -- the GST inside: split at their fee GST rate.
      coalesce(sum(CASE WHEN gateway_fee_gst_amount IS NULL
                        THEN round(coalesce(gateway_fee_amount, 0) * 100 / (100 + coalesce(fee_gst_rate, 18)), 2)
                        ELSE gateway_fee_amount END), 0) AS gateway_fee,
      coalesce(sum(CASE WHEN gateway_fee_gst_amount IS NULL
                        THEN coalesce(gateway_fee_amount, 0)
                             - round(coalesce(gateway_fee_amount, 0) * 100 / (100 + coalesce(fee_gst_rate, 18)), 2)
                        ELSE gateway_fee_gst_amount END), 0) AS gateway_fee_gst,
      coalesce(sum(CASE WHEN shipping_to_boutique THEN coalesce(courier_charge, 0) ELSE 0 END), 0) AS courier_charge,
      coalesce(sum(CASE WHEN o_cod_charge > 0 THEN 0 ELSE coalesce(cod_handling_charge, 0) END), 0) AS cod_handling,
      coalesce(sum(tcs_amount), 0) AS tcs,
      coalesce(sum(tds_amount), 0) AS tds,
      coalesce(sum(coalesce(rzp_reversed_amount, 0)), 0) AS reversed,
      coalesce(sum(net_payable - coalesce(rzp_reversed_amount, 0)), 0) AS net,
      -- What the customer paid as delivery charge that AllBoutiqs keeps (the
      -- boutique gets it only when it pays the courier itself).
      coalesce(sum(CASE WHEN NOT shipping_to_boutique AND status NOT IN ('cancelled', 'returned')
                        THEN coalesce(shipping_cost, 0) ELSE 0 END), 0) AS shipping_kept,
      -- Still to pay, by where it waits.
      coalesce(sum(net_payable - coalesce(rzp_reversed_amount, 0))
               FILTER (WHERE payout_id IS NULL AND rzp_transfer_status IS DISTINCT FROM 'released'
                       AND status NOT IN ('delivered', 'cancelled', 'returned')), 0) AS not_delivered,
      count(*) FILTER (WHERE payout_id IS NULL AND rzp_transfer_status IS DISTINCT FROM 'released'
                       AND status NOT IN ('delivered', 'cancelled', 'returned')) AS not_delivered_n,
      coalesce(sum(net_payable - coalesce(rzp_reversed_amount, 0))
               FILTER (WHERE payout_id IS NULL AND rzp_transfer_status IS DISTINCT FROM 'released'
                       AND status = 'delivered'), 0) AS delivered_unpaid,
      count(*) FILTER (WHERE payout_id IS NULL AND rzp_transfer_status IS DISTINCT FROM 'released'
                       AND status = 'delivered') AS delivered_unpaid_n,
      coalesce(sum(net_payable - coalesce(rzp_reversed_amount, 0))
               FILTER (WHERE payout_id IS NULL AND status IN ('cancelled', 'returned')), 0) AS owed,
      count(*) FILTER (WHERE payout_id IS NULL AND status IN ('cancelled', 'returned')) AS owed_n,
      coalesce(sum(coalesce(rzp_transfer_amount, net_payable)) FILTER (WHERE rzp_transfer_status = 'released'), 0) AS route_paid,
      count(*) FILTER (WHERE rzp_transfer_status = 'released') AS route_paid_n
    FROM parts
  ),
  payouts AS (
    SELECT
      coalesce(sum(net_payable) FILTER (WHERE status = 'paid'), 0) AS paid,
      count(*) FILTER (WHERE status = 'paid') AS paid_n,
      coalesce(sum(net_payable) FILTER (WHERE status IN ('pending', 'processing')), 0) AS in_transfer,
      count(*) FILTER (WHERE status IN ('pending', 'processing')) AS in_transfer_n,
      coalesce(sum(rzpx_fees) FILTER (WHERE status = 'paid'), 0) AS transfer_fees,
      coalesce(sum(rzpx_tax) FILTER (WHERE status = 'paid'), 0) AS transfer_fees_gst
    FROM vendor_payouts
  ),
  -- The customer's Cash on Delivery charge, on orders that weren't
  -- cancelled: before GST, and its GST (the parts' cod_fee_gst_amount; an
  -- order without that split had the GST inside at 18%).
  customer_cod AS (
    SELECT coalesce(o.cod_charge, 0) AS charge,
           CASE WHEN coalesce(g.gst, 0) > 0 THEN g.gst
                ELSE coalesce(o.cod_charge, 0) - round(coalesce(o.cod_charge, 0) * 100 / 118, 2) END AS gst
    FROM orders o
    LEFT JOIN LATERAL (SELECT sum(vo.cod_fee_gst_amount) AS gst FROM vendor_orders vo WHERE vo.order_id = o.id) g ON true
    WHERE o.order_status <> 'cancelled'
      AND (o.payment_method = 'cod' OR o.payment_status IN ('paid', 'partially_refunded', 'refunded'))
      AND coalesce(o.cod_charge, 0) > 0
  ),
  customer AS (
    SELECT coalesce(sum(charge - gst), 0) AS cod_charge,
           coalesce(sum(gst), 0) AS cod_charge_gst,
           count(*) AS cod_charge_n
    FROM customer_cod
  ),
  order_counts AS (
    SELECT count(*) FILTER (WHERE order_status <> 'cancelled') AS active_n,
           count(*) FILTER (WHERE order_status = 'cancelled') AS cancelled_n
    FROM orders
    WHERE payment_method = 'cod' OR payment_status IN ('paid', 'partially_refunded', 'refunded')
  )
  SELECT jsonb_build_object(
    'card', (SELECT to_jsonb(card) FROM card),
    'card_refunds', (SELECT to_jsonb(card_refunds) FROM card_refunds),
    'wallet', (SELECT to_jsonb(wallet) FROM wallet),
    'cod', (SELECT to_jsonb(cod) FROM cod),
    'bank_refunds', (SELECT to_jsonb(bank) FROM bank),
    'refund_charge', (SELECT to_jsonb(refund_charge) FROM refund_charge),
    'courier', (SELECT to_jsonb(courier) FROM courier),
    'settlements', (SELECT to_jsonb(settled) FROM settled),
    'boutiques', (SELECT to_jsonb(boutique) FROM boutique),
    'payouts', (SELECT to_jsonb(payouts) FROM payouts),
    'customer', (SELECT to_jsonb(customer) FROM customer),
    'orders', (SELECT to_jsonb(order_counts) FROM order_counts)
  )
  INTO v_result;

  RETURN v_result;
END;
$function$;

COMMENT ON FUNCTION public.admin_money_summary() IS
  'Admin > Payments / Dashboard / Settlements: every money figure, to the paisa (admins only)';

REVOKE ALL ON FUNCTION public.admin_money_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_money_summary() TO authenticated, service_role;
