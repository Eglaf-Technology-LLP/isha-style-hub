-- Every placed order has its tax invoice (statement check, 8 Dec 2026).
--
-- 20261208150000 issues the invoice when an order is placed, from then on.
-- Orders placed before it and not shipped yet still had none - stage:
-- #E87D2F75 and #1CCD864B (confirmed, 27 and 30 Nov), #CFF7A6FB, #26ED178A
-- and #D4770576 (8 Dec) - so they were missing from GSTR-1 and GSTR-8 while
-- the monthly summary (by order date) counted them. And no check caught it:
-- "invoice - credit notes" only looked at parts that had an invoice.
--
-- * Backfill: each placed part not cancelled and not invoiced gets its
--   invoice from generate-invoice now (same rule as
--   issue_invoices_on_order_placed; sent once this commits). Needs the
--   generate-invoice of 20261208150000 deployed first (an older one refuses
--   Cash on Delivery orders not yet shipped).
-- * money_checks 3/4 also cover parts that should have an invoice and have
--   none.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT vo.id
    FROM public.vendor_orders vo
    JOIN public.orders o ON o.id = vo.order_id
    WHERE vo.status NOT IN ('cancelled', 'qc_failed')
      AND coalesce(vo.qc_status, '') <> 'failed'
      AND o.order_status <> 'cancelled'
      AND CASE WHEN o.payment_method = 'cod' THEN o.confirmation_email_sent_at IS NOT NULL
               ELSE o.payment_status = 'paid' END
      AND NOT EXISTS (SELECT 1 FROM public.invoices i WHERE i.vendor_order_id = vo.id)
  LOOP
    PERFORM public.invoke_edge_function('generate-invoice', jsonb_build_object('vendor_order_id', r.id));
  END LOOP;
END $$;

-- money_checks as in 20261208200000, with checks 3/4 also on parts that
-- should have a tax invoice and have none (taxable value invoiced: 0).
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
    SELECT vo.*, v.name AS bname, '#' || upper(left(vo.order_id::text, 8)) AS ref, o.payment_method AS pay, o.cod_charge AS customer_cod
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
  -- 2. Fee GST on each part = 18% of its fees.
  SELECT 'Fee GST = rate x fees', p.bname, p.ref,
         round((p.commission_amount + p.tech_fee_amount + p.logistics_fee_amount) * p.fee_gst_rate / 100, 2), p.fee_gst_amount
  FROM parts p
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
         (SELECT coalesce(sum(vo.commission_amount + vo.tech_fee_amount + vo.logistics_fee_amount), 0)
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
