-- Statement: what a cancellation or return gave back, and the fee kept
-- (client check, 15 Dec 2026).
--
-- #9E69C4BF (Rs 45,200, Card EMI) was cancelled by the customer back to the
-- card: Rs 42,940 went back and Rs 2,260 was kept as the 5% cancellation fee
-- (AllBoutiqs invoice ABS/2627/00006). The statement's "Refunded" column
-- said 45,200: it is the boutique's sale that was reversed (its credit note
-- is 45,200 too), not the money the customer got.
--
-- statement_lines gains two columns at the end, for admins only (NULL for a
-- boutique):
--   refund_fee            the fee kept from the customer, GST included: a
--                         customer's own cancellation to the original
--                         payment (5%), a return's refund charge;
--   refunded_to_customer  what the customer got back (bank, card or wallet)
--                         = the refund less that fee.
-- "refunded" stays the value reversed, before any fee - shown now as
-- "Cancelled / returned value". A return over several boutique parts shares
-- its refund and charge by the items' amounts.
--
-- The return type changes, so the function is dropped and created again
-- (as 20261214100000, plus the above).

DROP FUNCTION IF EXISTS public.statement_lines(uuid, date, date, date);

CREATE FUNCTION public.statement_lines(_vendor_id uuid, _from date, _to date, _payout_day date DEFAULT NULL)
 RETURNS TABLE(vendor_id uuid, boutique_code text, boutique_name text, vendor_order_id uuid, order_number text, order_date date, delivered_on date, status text, payment_method text, supply_type text, goods_value numeric, product_value numeric, gst numeric, commission numeric, tech_fee numeric, fee_gst numeric, gateway_fee numeric, courier numeric, cod_charge numeric, refunded numeric, net_taxable numeric, tcs_rate numeric, tcs_cgst numeric, tcs_sgst numeric, tcs_igst numeric, tds_rate numeric, tds numeric, net_payout numeric, payout_status text, payment_date date, utr text, fee_invoice_number text, discount numeric, shipping_credit numeric, returned_value numeric, processing_fee_gst numeric, processing_fee_rate numeric, paid_via text, refund_fee numeric, refunded_to_customer numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin boolean := coalesce(public.has_role(auth.uid(), 'admin'), false) OR auth.role() IS NOT DISTINCT FROM 'service_role';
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
  -- completed return's items at their own amounts. Beside it the fee kept
  -- from that (a customer's own cancellation to the original payment: 5%;
  -- a return's refund charge), GST included, and what the customer actually
  -- got back = refund less the fee (client check, 15 Dec 2026: #9E69C4BF
  -- showed 45,200 refunded where 42,940 went back to the card).
  cancel_refunds AS (
    SELECT oc.vendor_order_id AS vo_id,
           sum(coalesce(oc.refund_amount, 0)) AS amt,
           sum(coalesce(oc.refund_fee, 0) + coalesce(oc.refund_fee_gst, 0)) AS fee,
           sum(coalesce(oc.refund_amount, 0) - coalesce(oc.refund_fee, 0) - coalesce(oc.refund_fee_gst, 0)) AS paid_back
    FROM order_cancellations oc
    WHERE oc.vendor_order_id IN (SELECT id FROM base)
    GROUP BY oc.vendor_order_id
  ),
  -- A return's items, each with its boutique part. The refund and its charge
  -- are on the return itself, so a return over several parts shares them by
  -- the items' amounts.
  return_items AS (
    SELECT rr.id AS rr_id, oi.vendor_order_id AS vo_id,
           coalesce((elem->>'amount')::numeric, (elem->>'price')::numeric * coalesce((elem->>'quantity')::int, oi.quantity)) AS amt,
           rr.refund_amount AS rr_refund,
           coalesce(rr.refund_fee, 0) + coalesce(rr.refund_fee_gst, 0) AS rr_fee
    FROM return_requests rr
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(rr.items, '[]'::jsonb)) AS elem
    JOIN order_items oi ON oi.id = (elem->>'order_item_id')::uuid
    WHERE rr.request_type = 'return' AND rr.status = 'completed'
      AND rr.order_id IN (SELECT order_id FROM base)
  ),
  return_totals AS (
    SELECT rr_id, sum(amt) AS total FROM return_items GROUP BY rr_id
  ),
  return_refunds AS (
    SELECT ri.vo_id,
           sum(ri.amt) AS amt,
           sum(CASE WHEN rt.total > 0 THEN ri.rr_fee * ri.amt / rt.total ELSE 0 END) AS fee,
           sum(CASE WHEN rt.total > 0
                    THEN (coalesce(ri.rr_refund, rt.total) - ri.rr_fee) * ri.amt / rt.total
                    ELSE 0 END) AS paid_back
    FROM return_items ri
    JOIN return_totals rt ON rt.rr_id = ri.rr_id
    WHERE ri.vo_id IN (SELECT id FROM base)
    GROUP BY ri.vo_id
  ),
  calc AS (
    SELECT b.*,
           round(coalesce(cr.amt, 0) + coalesce(rf.amt, 0), 2) AS refunded_amt,
           round(coalesce(cr.fee, 0) + coalesce(rf.fee, 0), 2) AS refund_fee_amt,
           round(coalesce(cr.paid_back, 0) + coalesce(rf.paid_back, 0), 2) AS paid_back_amt,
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
         t.pay_via,
         -- The fee kept from the customer and what they got back: AllBoutiqs'
         -- figures, for admins only (a boutique gets NULL).
         CASE WHEN v_admin THEN t.refund_fee_amt END,
         CASE WHEN v_admin THEN t.paid_back_amt END
  FROM taxed t
  ORDER BY t.order_created, t.bname;
END;
$function$;
REVOKE ALL ON FUNCTION public.statement_lines(uuid, date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.statement_lines(uuid, date, date, date) TO authenticated, service_role;
