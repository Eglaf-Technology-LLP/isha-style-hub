-- The customer's tax invoice is issued as soon as the order is placed
-- (client, 8 Dec 2026: "invoice order aate hi banana chahiye", Cash on
-- Delivery too, and the invoice says it is a Cash on Delivery order).
-- Until now a Cash on Delivery part was invoiced only once its goods were on
-- their way, and an online one on first request or at Ship Now.
--
-- "Placed" is the moment the customer's "Order placed" notice goes out
-- (notify_customer_order_placed): an online or wallet order when its payment
-- goes through; a Cash on Delivery order when checkout claims its
-- order-placed email (orders.confirmation_email_sent_at), which it does only
-- once the order is priced and its stock taken - before that checkout may
-- still drop it.
--
-- Each boutique part not cancelled and not invoiced yet gets its invoice
-- from generate-invoice (called with the service role; the invoice is made
-- in one place, _shared/invoice.ts). The call is queued with the update and
-- sent once it commits. If it fails (no GSTIN, no HSN code on a category),
-- nothing else is held up: the invoice is issued on first request or at Ship
-- Now, as before. A part cancelled after this gets its credit note from
-- credit_note_on_part_cancelled, as before.

CREATE OR REPLACE FUNCTION public.issue_invoices_on_order_placed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.order_status = 'cancelled' THEN
    RETURN NULL;
  END IF;
  IF NEW.payment_method = 'cod' THEN
    IF NOT (OLD.confirmation_email_sent_at IS NULL AND NEW.confirmation_email_sent_at IS NOT NULL) THEN
      RETURN NULL;
    END IF;
  ELSIF NOT (NEW.payment_status = 'paid' AND OLD.payment_status NOT IN ('paid', 'refunded')) THEN
    RETURN NULL;
  END IF;
  FOR r IN
    SELECT vo.id
    FROM public.vendor_orders vo
    WHERE vo.order_id = NEW.id
      AND vo.status NOT IN ('cancelled', 'qc_failed')
      AND NOT EXISTS (SELECT 1 FROM public.invoices i WHERE i.vendor_order_id = vo.id)
  LOOP
    PERFORM public.invoke_edge_function('generate-invoice', jsonb_build_object('vendor_order_id', r.id));
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_invoices_on_order_placed() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS issue_invoices_on_order_placed ON public.orders;
CREATE TRIGGER issue_invoices_on_order_placed
  AFTER UPDATE OF payment_status, confirmation_email_sent_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.issue_invoices_on_order_placed();
