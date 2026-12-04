-- Nobody chooses where a return goes, or where its refund goes, after the
-- customer asks (user's decision, 4 Dec 2026):
-- - Every return goes to the AllBoutiqs warehouse (set_return_destination
--   sets it from the order's route at insert). The admin's "Straight to the
--   boutique" choice is gone: the destination can't be changed by a browser
--   session (admin included).
-- - Where the refund goes is the customer's choice on the request
--   (prepare_return_request: the wallet only when they paid from it). Admin
--   and boutique only see it: refund_method can't be changed by a browser
--   session either.
-- Server code (service role / SECURITY DEFINER functions) is not limited.
--
-- guard_return_warehouse_fields as in 20261011100000_warehouse_logistics,
-- with the two locks first.
CREATE OR REPLACE FUNCTION public.guard_return_warehouse_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user::text IN ('anon', 'authenticated') THEN
    IF NEW.return_destination IS DISTINCT FROM OLD.return_destination THEN
      RAISE EXCEPTION 'A return always goes to the AllBoutiqs warehouse - where it goes can''t be changed'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.refund_method IS DISTINCT FROM OLD.refund_method THEN
      RAISE EXCEPTION 'Where the refund goes is the customer''s choice on the request - it can''t be changed'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.return_destination IS DISTINCT FROM OLD.return_destination THEN
    IF NEW.return_destination = 'warehouse'
       AND NOT EXISTS (SELECT 1 FROM public.orders WHERE id = NEW.order_id AND warehouse_id IS NOT NULL) THEN
      RAISE EXCEPTION 'This order was not shipped through the warehouse';
    END IF;
    IF EXISTS (SELECT 1 FROM public.shipments WHERE return_request_id = NEW.id AND status <> 'cancelled') THEN
      RAISE EXCEPTION 'A courier pickup is already booked for this request - cancel it before changing where it goes';
    END IF;
  END IF;

  IF NOT public.is_server_or_warehouse() AND (
       NEW.received_at_warehouse_at IS DISTINCT FROM OLD.received_at_warehouse_at
    OR NEW.received_by IS DISTINCT FROM OLD.received_by
    OR NEW.warehouse_shelf IS DISTINCT FROM OLD.warehouse_shelf
    OR NEW.warehouse_qc_status IS DISTINCT FROM OLD.warehouse_qc_status
    OR NEW.warehouse_qc_notes IS DISTINCT FROM OLD.warehouse_qc_notes
    OR NEW.warehouse_qc_at IS DISTINCT FROM OLD.warehouse_qc_at
    OR NEW.warehouse_qc_by IS DISTINCT FROM OLD.warehouse_qc_by
    OR NEW.replacement_received_at IS DISTINCT FROM OLD.replacement_received_at
    OR NEW.replacement_qc_status IS DISTINCT FROM OLD.replacement_qc_status
    OR NEW.replacement_qc_notes IS DISTINCT FROM OLD.replacement_qc_notes
    OR (NEW.status IS DISTINCT FROM OLD.status
        AND NEW.status IN ('at_warehouse', 'qc_failed', 'qc_passed', 'replacement_shipped', 'returned_to_customer'))) THEN
    RAISE EXCEPTION 'Only the AllBoutiqs warehouse can change this';
  END IF;

  -- A warehouse return is completed by the warehouse's inspection (which
  -- issues the refund), not by hand.
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed'
     AND NEW.return_destination = 'warehouse' AND NOT public.is_server_or_warehouse() THEN
    RAISE EXCEPTION 'This return is completed by the warehouse once it passes inspection';
  END IF;
  RETURN NEW;
END;
$$;
