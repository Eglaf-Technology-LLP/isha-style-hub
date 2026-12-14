-- A customer's own cancellation, refunded to the original payment: 95% back,
-- 5% kept as a cancellation fee (GST included), with AllBoutiqs' invoice to
-- the customer for it (client check, 14 Dec 2026; as the FAQ already says).
-- To the AllBoutiqs wallet: 100%. Cancelled by the boutique or AllBoutiqs:
-- 100%. The fee is worked out where the refund is (cancelOneVendorOrder in
-- supabase/functions/_shared/cancellation.ts) and kept on the cancellation
-- (order_cancellations.refund_fee / refund_fee_gst), like the refund charge.
--
-- * The invoice is a row of platform_invoices (AllBoutiqs' own ABS series,
--   so it is in "AllBoutiqs invoices to customers" and its GSTR-1 B2CS):
--   cancellation_fee_amount (GST included), order_cancellation_id. SAC
--   = the fee SAC in force (platform_rates.fee_sac_code), 18% GST, place of
--   supply = the customer's delivery state - to be confirmed by the CA.
-- * A part keeps at most one invoice for its COD fee / shipping (the unique
--   index is now on those rows only), and everything that looks that one up
--   (issue_platform_invoice, issue_platform_credit_note,
--   issue_missing_platform_credit_notes, money_checks check 10) skips the
--   cancellation fee invoice - a cancelled part's credit note cancels the
--   COD fee / shipping invoice, never the fee the customer was charged.
-- * Issued by a trigger when the cancellation is recorded with a fee.
-- * money_checks check 11: the invoice = the fee kept.

ALTER TABLE public.platform_invoices
  ADD COLUMN IF NOT EXISTS cancellation_fee_amount numeric(12,2) NOT NULL DEFAULT 0
    CHECK (cancellation_fee_amount >= 0),
  ADD COLUMN IF NOT EXISTS order_cancellation_id uuid UNIQUE
    REFERENCES public.order_cancellations(id) ON DELETE CASCADE;

COMMENT ON COLUMN public.platform_invoices.cancellation_fee_amount IS
  'A customer''s cancellation fee, GST included (5% of what went back to the original payment). Only on the invoice for that cancellation (order_cancellation_id).';
COMMENT ON COLUMN public.platform_invoices.order_cancellation_id IS
  'Set on AllBoutiqs'' invoice for a customer''s cancellation fee; NULL on the part''s COD fee / shipping invoice.';

-- One COD fee / shipping invoice per part; a cancellation fee invoice beside it.
DO $$
DECLARE
  c text;
BEGIN
  SELECT conname INTO c
  FROM pg_constraint
  WHERE conrelid = 'public.platform_invoices'::regclass AND contype = 'u'
    AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
                        WHERE attrelid = 'public.platform_invoices'::regclass AND attname = 'vendor_order_id')]::smallint[];
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.platform_invoices DROP CONSTRAINT %I', c);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS platform_invoices_charges_per_part
  ON public.platform_invoices (vendor_order_id) WHERE order_cancellation_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_platform_invoices_vendor_order ON public.platform_invoices (vendor_order_id);

-- ---------------------------------------------------------------------------
-- The part's COD fee / shipping invoice: as 20261113120000_cod_fee_3pct,
-- looking up only that one
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.issue_platform_invoice(_vendor_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  vo public.vendor_orders;
  o public.orders;
  v_id uuid;
  v_rate numeric := 18;
  v_shipping numeric;
  v_cod numeric;
  v_cod_fee numeric;
  v_total numeric;
  v_taxable numeric;
  v_tax numeric;
  v_pos text;
  v_intra boolean;
BEGIN
  SELECT id INTO v_id FROM platform_invoices WHERE vendor_order_id = _vendor_order_id AND order_cancellation_id IS NULL;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  SELECT * INTO vo FROM vendor_orders WHERE id = _vendor_order_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO o FROM orders WHERE id = vo.order_id;
  v_shipping := CASE WHEN coalesce(vo.shipping_to_boutique, false) THEN 0 ELSE coalesce(vo.shipping_cost, 0) END;

  IF EXISTS (SELECT 1 FROM vendor_orders x WHERE x.order_id = o.id
             AND (x.cod_fee_amount > 0 OR x.cod_fee_gst_amount > 0)) THEN
    -- This part's own COD fee.
    v_cod_fee := vo.cod_fee_amount;
    v_cod := vo.cod_fee_amount + vo.cod_fee_gst_amount;
  ELSE
    -- Orders from before 13 Nov 2026: the order's whole COD charge, on its
    -- first AllBoutiqs invoice.
    v_cod_fee := NULL;
    v_cod := CASE WHEN EXISTS (SELECT 1 FROM platform_invoices WHERE order_id = o.id AND cod_amount > 0) THEN 0
                  ELSE coalesce(o.cod_charge, 0) END;
  END IF;
  v_total := round(v_shipping + v_cod, 2);
  IF v_total <= 0 THEN RETURN NULL; END IF;

  v_pos := gst_state_code(o.shipping_address->>'state');
  v_intra := v_pos = '24';
  v_taxable := CASE WHEN v_cod_fee IS NOT NULL
    THEN round(v_shipping / (1 + v_rate / 100), 2) + v_cod_fee
    ELSE round(v_total / (1 + v_rate / 100), 2) END;
  v_tax := v_total - v_taxable;

  INSERT INTO platform_invoices (
    invoice_number, order_id, vendor_order_id, goods_invoice_id, issued_at,
    supplier_name, supplier_gstin, supplier_state_code,
    billing_name, billing_address, billing_state, place_of_supply_code, supply_type,
    sac_code, gst_rate, shipping_amount, cod_amount,
    taxable_value, cgst_amount, sgst_amount, igst_amount, total
  ) VALUES (
    next_platform_invoice_number(now()), o.id, vo.id,
    (SELECT i.id FROM invoices i WHERE i.vendor_order_id = vo.id), now(),
    'AllBoutiqs Private Limited', '24ABGCA7307J1ZP', '24',
    o.customer_name, o.shipping_address,
    (SELECT s.name FROM indian_states s WHERE s.gst_code = v_pos), v_pos,
    CASE WHEN v_intra THEN 'intra_state' ELSE 'inter_state' END,
    '996812', v_rate, v_shipping, v_cod,
    v_taxable,
    CASE WHEN v_intra THEN round(v_tax / 2, 2) ELSE 0 END,
    CASE WHEN v_intra THEN v_tax - round(v_tax / 2, 2) ELSE 0 END,
    CASE WHEN v_intra THEN 0 ELSE v_tax END,
    v_total
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_platform_invoice(uuid) FROM public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Its credit note: as 20261208200000_allboutiqs_credit_notes, never on the
-- cancellation fee invoice
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.issue_platform_credit_note(_vendor_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.platform_invoices;
  v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vendor_orders WHERE id = _vendor_order_id AND status = 'cancelled') THEN
    RETURN NULL;
  END IF;
  SELECT * INTO p FROM platform_invoices WHERE vendor_order_id = _vendor_order_id AND order_cancellation_id IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM platform_credit_notes WHERE platform_invoice_id = p.id;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  INSERT INTO platform_credit_notes (
    credit_note_number, platform_invoice_id, order_id, vendor_order_id, reason, issued_at,
    invoice_number, invoice_date, invoice_total,
    supplier_name, supplier_gstin, supplier_state_code,
    billing_name, billing_address, billing_state, place_of_supply_code, supply_type,
    sac_code, gst_rate, shipping_amount, cod_amount,
    taxable_value, cgst_amount, sgst_amount, igst_amount, total
  ) VALUES (
    next_platform_credit_note_number(now()), p.id, p.order_id, p.vendor_order_id, 'cancelled', now(),
    p.invoice_number, p.issued_at, p.total,
    p.supplier_name, p.supplier_gstin, p.supplier_state_code,
    p.billing_name, p.billing_address, p.billing_state, p.place_of_supply_code, p.supply_type,
    p.sac_code, p.gst_rate, p.shipping_amount, p.cod_amount,
    p.taxable_value, p.cgst_amount, p.sgst_amount, p.igst_amount, p.total
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_platform_credit_note(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.issue_missing_platform_credit_notes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can issue AllBoutiqs credit notes';
  END IF;
  FOR r IN
    SELECT p.vendor_order_id FROM platform_invoices p JOIN vendor_orders vo ON vo.id = p.vendor_order_id
    WHERE vo.status = 'cancelled'
      AND p.order_cancellation_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM platform_credit_notes c WHERE c.platform_invoice_id = p.id)
    ORDER BY p.issued_at
  LOOP
    IF public.issue_platform_credit_note(r.vendor_order_id) IS NOT NULL THEN
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_missing_platform_credit_notes() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.issue_missing_platform_credit_notes() TO authenticated;

-- ---------------------------------------------------------------------------
-- AllBoutiqs' invoice for a customer's cancellation fee
-- ---------------------------------------------------------------------------

-- Issued now if it hasn't been. Returns its id, or NULL when the
-- cancellation kept no fee.
CREATE OR REPLACE FUNCTION public.issue_cancellation_fee_invoice(_cancellation_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  oc public.order_cancellations;
  o public.orders;
  v_id uuid;
  v_fee numeric;
  v_tax numeric;
  v_pos text;
  v_intra boolean;
BEGIN
  SELECT id INTO v_id FROM platform_invoices WHERE order_cancellation_id = _cancellation_id;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  SELECT * INTO oc FROM order_cancellations WHERE id = _cancellation_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_fee := round(coalesce(oc.refund_fee, 0), 2);
  v_tax := round(coalesce(oc.refund_fee_gst, 0), 2);
  IF v_fee <= 0 THEN RETURN NULL; END IF;

  SELECT * INTO o FROM orders WHERE id = oc.order_id;
  v_pos := gst_state_code(o.shipping_address->>'state');
  v_intra := v_pos = '24';

  INSERT INTO platform_invoices (
    invoice_number, order_id, vendor_order_id, order_cancellation_id, goods_invoice_id, issued_at,
    supplier_name, supplier_gstin, supplier_state_code,
    billing_name, billing_address, billing_state, place_of_supply_code, supply_type,
    sac_code, gst_rate, shipping_amount, cod_amount, cancellation_fee_amount,
    taxable_value, cgst_amount, sgst_amount, igst_amount, total
  ) VALUES (
    next_platform_invoice_number(now()), o.id, oc.vendor_order_id, oc.id,
    (SELECT i.id FROM invoices i WHERE i.vendor_order_id = oc.vendor_order_id LIMIT 1), now(),
    'AllBoutiqs Private Limited', '24ABGCA7307J1ZP', '24',
    o.customer_name, o.shipping_address,
    (SELECT s.name FROM indian_states s WHERE s.gst_code = v_pos), v_pos,
    CASE WHEN v_intra THEN 'intra_state' ELSE 'inter_state' END,
    (rates_on(now())).fee_sac_code, round(v_tax * 100 / v_fee), 0, 0, v_fee + v_tax,
    v_fee,
    CASE WHEN v_intra THEN round(v_tax / 2, 2) ELSE 0 END,
    CASE WHEN v_intra THEN v_tax - round(v_tax / 2, 2) ELSE 0 END,
    CASE WHEN v_intra THEN 0 ELSE v_tax END,
    v_fee + v_tax
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_cancellation_fee_invoice(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cancellation_fee_invoice_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.issue_cancellation_fee_invoice(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'AllBoutiqs cancellation fee invoice not issued for cancellation %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.cancellation_fee_invoice_on_insert() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS cancellation_fee_invoice_on_insert ON public.order_cancellations;
CREATE TRIGGER cancellation_fee_invoice_on_insert
  AFTER INSERT ON public.order_cancellations
  FOR EACH ROW WHEN (coalesce(NEW.refund_fee, 0) > 0)
  EXECUTE FUNCTION public.cancellation_fee_invoice_on_insert();

-- ---------------------------------------------------------------------------
-- Money checks: as 20261214100000_payment_processing_fee_emi, check 10 on
-- the COD fee / shipping invoice only, and check 11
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
  FROM parts p JOIN platform_invoices pi ON pi.vendor_order_id = p.id AND pi.order_cancellation_id IS NULL
  UNION ALL
  -- 11. A customer's cancellation fee (client, 14 Dec 2026): AllBoutiqs'
  -- invoice for it = the fee kept back from the refund, GST included.
  SELECT 'AllBoutiqs invoice = cancellation fee kept', p.bname, coalesce(pi.invoice_number, p.ref),
         coalesce(oc.refund_fee, 0) + coalesce(oc.refund_fee_gst, 0), coalesce(pi.total, 0)
  FROM parts p
  JOIN order_cancellations oc ON oc.vendor_order_id = p.id
  LEFT JOIN platform_invoices pi ON pi.order_cancellation_id = oc.id
  WHERE coalesce(oc.refund_fee, 0) + coalesce(oc.refund_fee_gst, 0) > 0
  )
  SELECT c.check_name, c.boutique_name, c.reference, c.expected, c.actual, round(c.actual - c.expected, 2)
  FROM checks c;
END;
$function$;

REVOKE ALL ON FUNCTION public.money_checks(uuid, date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.money_checks(uuid, date, date, date) TO authenticated, service_role;
