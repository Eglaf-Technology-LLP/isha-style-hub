-- AllBoutiqs' own credit notes to customers (GST section 34), on its own
-- invoices (platform_invoices, ABS/...: the Cash on Delivery fee and any
-- shipping charge that is AllBoutiqs').
--
-- Until now a boutique part cancelled after invoicing got the boutique's
-- credit note (credit_notes) but its AllBoutiqs invoice stayed: the customer
-- never paid that COD fee (Cash on Delivery is collected at delivery) or got
-- the shipping charge back (a cancellation refunds subtotal + shipping), yet
-- AllBoutiqs' GSTR-1 B2CS still showed it. Statement check, 8 Dec 2026 (stage):
-- ABS/2627/00001 (Rs 835.44, #A126ECA9) and ABS/2627/00002 (Rs 35.40,
-- #FC5B5581) were both for cancelled Cash on Delivery orders. Since
-- 20261208150000 a COD order is invoiced as soon as it is placed, so every
-- cancelled COD order would leave one behind.
--
-- * A part cancelled ('cancelled') with an AllBoutiqs invoice gets a credit
--   note for the whole invoice, once. A part only on its way back
--   ('returned', RTO) keeps it: admin either sends it again (the customer
--   then pays) or cancels it (credit note then).
-- * Numbering: AllBoutiqs' own series per financial year, ABS/2627/C00001
--   (15 characters; its invoices are ABS/2627/00001).
-- * Issued by a trigger; a problem never blocks the cancellation (logged),
--   and issue_missing_platform_credit_notes() issues any that are missing.
-- * money_checks gets one more check: AllBoutiqs invoice - its credit notes
--   = what the customer pays AllBoutiqs (0 for a cancelled part).

CREATE TABLE IF NOT EXISTS public.platform_credit_note_series (
  fiscal_year text PRIMARY KEY CHECK (fiscal_year ~ '^[0-9]{4}$'),
  last_serial integer NOT NULL DEFAULT 0
);
ALTER TABLE public.platform_credit_note_series ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.platform_credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  -- One credit note per invoice: it always credits the whole invoice.
  platform_invoice_id uuid NOT NULL UNIQUE REFERENCES public.platform_invoices(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  vendor_order_id uuid NOT NULL REFERENCES public.vendor_orders(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('cancelled')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  -- The invoice it reduces (snapshot).
  invoice_number text NOT NULL,
  invoice_date timestamptz NOT NULL,
  invoice_total numeric(12,2) NOT NULL,
  supplier_name text NOT NULL,
  supplier_gstin text NOT NULL,
  supplier_state_code text NOT NULL,
  billing_name text,
  billing_address jsonb,
  billing_state text,
  place_of_supply_code text,
  supply_type text NOT NULL CHECK (supply_type IN ('intra_state', 'inter_state')),
  sac_code text NOT NULL,
  gst_rate numeric(5,2) NOT NULL,
  -- Each including GST, as on the invoice.
  shipping_amount numeric(12,2) NOT NULL DEFAULT 0,
  cod_amount numeric(12,2) NOT NULL DEFAULT 0,
  taxable_value numeric(12,2) NOT NULL,
  cgst_amount numeric(12,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(12,2) NOT NULL DEFAULT 0,
  igst_amount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_credit_notes_order ON public.platform_credit_notes(order_id);
CREATE INDEX IF NOT EXISTS idx_platform_credit_notes_vendor_order ON public.platform_credit_notes(vendor_order_id);
CREATE INDEX IF NOT EXISTS idx_platform_credit_notes_issued ON public.platform_credit_notes(issued_at);

DROP TRIGGER IF EXISTS update_platform_credit_notes_updated_at ON public.platform_credit_notes;
CREATE TRIGGER update_platform_credit_notes_updated_at
  BEFORE UPDATE ON public.platform_credit_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.platform_credit_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Customers read AllBoutiqs credit notes on their orders" ON public.platform_credit_notes;
CREATE POLICY "Customers read AllBoutiqs credit notes on their orders" ON public.platform_credit_notes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = platform_credit_notes.order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS "Admins read AllBoutiqs credit notes" ON public.platform_credit_notes;
CREATE POLICY "Admins read AllBoutiqs credit notes" ON public.platform_credit_notes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.next_platform_credit_note_number(_at timestamptz)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fy text := public.fiscal_year_code(_at);
  v_serial integer;
BEGIN
  INSERT INTO platform_credit_note_series (fiscal_year, last_serial) VALUES (v_fy, 1)
  ON CONFLICT (fiscal_year) DO UPDATE SET last_serial = platform_credit_note_series.last_serial + 1
  RETURNING last_serial INTO v_serial;
  RETURN 'ABS/' || v_fy || '/C' || lpad(v_serial::text, 5, '0');
END;
$$;
REVOKE ALL ON FUNCTION public.next_platform_credit_note_number(timestamptz) FROM public, anon, authenticated;

-- The credit note on a cancelled part's AllBoutiqs invoice, issued now if it
-- hasn't been. Returns its id, or NULL when the part isn't cancelled or has
-- no AllBoutiqs invoice.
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
  SELECT * INTO p FROM platform_invoices WHERE vendor_order_id = _vendor_order_id;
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

CREATE OR REPLACE FUNCTION public.platform_credit_note_on_part_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.issue_platform_credit_note(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'AllBoutiqs credit note not issued for boutique order %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_credit_note_on_part_cancelled() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS platform_credit_note_on_part_cancelled ON public.vendor_orders;
CREATE TRIGGER platform_credit_note_on_part_cancelled
  AFTER UPDATE OF status ON public.vendor_orders
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled')
  EXECUTE FUNCTION public.platform_credit_note_on_part_cancelled();

-- Admins: issue any that are missing.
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

-- A part already cancelled gets no AllBoutiqs invoice afterwards (there is
-- nothing for the customer to pay AllBoutiqs): issue_missing_platform_invoices
-- used to issue one for any part with a goods invoice.
CREATE OR REPLACE FUNCTION public.issue_missing_platform_invoices()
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
    RAISE EXCEPTION 'Only admins can issue AllBoutiqs invoices';
  END IF;
  FOR r IN
    SELECT i.vendor_order_id FROM invoices i
    WHERE NOT EXISTS (SELECT 1 FROM platform_invoices p WHERE p.vendor_order_id = i.vendor_order_id)
      AND NOT EXISTS (SELECT 1 FROM vendor_orders vo WHERE vo.id = i.vendor_order_id AND vo.status = 'cancelled')
    ORDER BY i.issued_at
  LOOP
    IF public.issue_platform_invoice(r.vendor_order_id) IS NOT NULL THEN
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;

-- money_checks as in 20261128130000, plus check 10.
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
  -- 3/4. Invoiced parts: sale after returns = tax invoice - credit notes.
  SELECT 'Taxable value = invoice - credit notes', p.bname, p.ref, i.taxable - coalesce(c.taxable, 0), p.product_value
  FROM parts p JOIN inv i ON i.vo_id = p.id LEFT JOIN cn c ON c.vo_id = p.id
  UNION ALL
  SELECT 'Goods value = invoice - credit notes', p.bname, p.ref, i.total - coalesce(c.total, 0), p.goods_value
  FROM parts p JOIN inv i ON i.vo_id = p.id LEFT JOIN cn c ON c.vo_id = p.id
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

-- Parts cancelled before today keep no AllBoutiqs invoice uncredited.
SELECT public.issue_missing_platform_credit_notes();
