-- One e-way bill request per movement until it's cancelled (user, 14 Dec 2026).
--
-- A movement = an order part + its leg (+ the return / send-back it belongs
-- to). Only one *pending* request per movement was enforced
-- (eway_bills_one_pending). Once the bill was made and put on a booking, a
-- new request for the same leg could be raised again: order #366ABADD got a
-- second "Boutique to AllBoutiqs warehouse" request on 11-12-2026, on the
-- same tax invoice whose bill (6822 3240 3758) was already on the picked-up
-- parcel. The portal allows one e-way bill per document anyway.
--
-- Now:
--   * the edge functions take the movement's request whatever its booking
--     (a booking after a cancelled one carries the same bill), and Admin >
--     E-way bills > New request refuses a second one with what exists;
--   * this trigger refuses any second request while one isn't cancelled -
--     as a unique violation, so the functions' "asked at the same moment"
--     handling picks up the existing one;
--   * the watcher no longer treats a bill on a cancelled booking as missing;
--   * requests already raised twice, still waiting and without a number, are
--     cancelled (an earlier one of the movement was already made).

-- 1. The guard.
CREATE OR REPLACE FUNCTION public.refuse_second_eway_bill_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing eway_bills%ROWTYPE;
BEGIN
  -- A new request, or a cancelled one brought back. Saving a number or dates
  -- on a request that already counts isn't a second one.
  IF NEW.status = 'cancelled' OR (TG_OP = 'UPDATE' AND OLD.status <> 'cancelled') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_existing
  FROM eway_bills b
  WHERE b.vendor_order_id = NEW.vendor_order_id
    AND b.leg = NEW.leg
    AND b.return_request_id IS NOT DISTINCT FROM NEW.return_request_id
    AND b.send_back_id IS NOT DISTINCT FROM NEW.send_back_id
    AND b.status <> 'cancelled'
    AND b.id <> NEW.id
  ORDER BY b.created_at DESC
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'This movement already has an e-way bill request (%, %) - cancel it first if a new one is really needed',
      coalesce('e-way bill ' || v_existing.ewb_number, 'waiting for its number'), v_existing.document_number
      USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.refuse_second_eway_bill_request() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS refuse_second_eway_bill_request_trigger ON public.eway_bills;
CREATE TRIGGER refuse_second_eway_bill_request_trigger
  BEFORE INSERT OR UPDATE OF status ON public.eway_bills
  FOR EACH ROW
  WHEN (NEW.status <> 'cancelled')
  EXECUTE FUNCTION public.refuse_second_eway_bill_request();

-- 2. The watcher: a part that passed inspection is only missing its request
--    when the movement has none that isn't cancelled.
CREATE OR REPLACE FUNCTION public.eway_bill_missing_requests()
RETURNS TABLE(vendor_order_id uuid, leg text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (SELECT eway_bill_threshold AS limit_value FROM platform_settings LIMIT 1)
  SELECT vo.id, 'warehouse_to_customer'
  FROM vendor_orders vo
  CROSS JOIN s
  WHERE vo.status = 'at_warehouse' AND vo.qc_status = 'passed'
    AND (vo.dispatch_id IS NULL OR EXISTS (
      SELECT 1 FROM warehouse_dispatches d WHERE d.id = vo.dispatch_id AND d.status = 'packing'
    ))
    AND NOT EXISTS (
      SELECT 1 FROM eway_bills b
      WHERE b.vendor_order_id = vo.id AND b.leg = 'warehouse_to_customer'
        AND b.return_request_id IS NULL AND b.send_back_id IS NULL
        AND b.status <> 'cancelled'
    )
    AND public.vendor_order_invoice_value(vo.id) > s.limit_value;
$$;

REVOKE ALL ON FUNCTION public.eway_bill_missing_requests() FROM public, anon, authenticated;

-- 3. Second requests already raised: still waiting, no number, and an
--    earlier request of the same movement was already made.
DO $$
DECLARE
  v_count int;
BEGIN
  WITH dup AS (
    SELECT p.id, (
      SELECT a.ewb_number FROM public.eway_bills a
      WHERE a.vendor_order_id = p.vendor_order_id
        AND a.leg = p.leg
        AND a.return_request_id IS NOT DISTINCT FROM p.return_request_id
        AND a.send_back_id IS NOT DISTINCT FROM p.send_back_id
        AND a.status = 'active'
        AND a.created_at < p.created_at
      ORDER BY a.created_at DESC
      LIMIT 1
    ) AS made
    FROM public.eway_bills p
    WHERE p.status = 'pending' AND p.ewb_number IS NULL
  )
  UPDATE public.eway_bills b
  SET status = 'cancelled',
      cancelled_at = now(),
      cancel_reason = 'Raised twice: e-way bill ' || dup.made || ' was already made for this movement'
  FROM dup
  WHERE b.id = dup.id AND dup.made IS NOT NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Second e-way bill requests cancelled: %', v_count;

  -- Movements with two bills made (two numbers): left for an admin.
  SELECT count(*) INTO v_count FROM (
    SELECT 1 FROM public.eway_bills
    WHERE status = 'active'
    GROUP BY vendor_order_id, leg, return_request_id, send_back_id
    HAVING count(*) > 1
  ) t;
  IF v_count > 0 THEN
    RAISE NOTICE 'Movements with two e-way bills made, left for an admin: %', v_count;
  END IF;
END;
$$;
