-- The customer gets an email at every step (client, 8 Dec 2026, after no
-- cancel or refund email reached the customer for 5 cancelled orders). Placed,
-- Being prepared, Shipped, Out for delivery and Delivered were already
-- emailed; cancellations now are too, by the functions that cancel (they
-- waited for nothing before, and the email was cut off). These three are
-- sent from the database, whatever made them happen:
--
-- * Refund done: a refund through the payment gateway is processed
--   (refunds.status -> 'processed', from Razorpay's refund.processed
--   webhook) - send-order-email "refunded". A wallet refund is done at once
--   and is in the cancellation / return email.
-- * Credit note: a GST credit note is issued (credit_notes, by the
--   cancellation / RTO / return triggers) - send-order-email "credit_note".
-- * Return requested: the customer's return request is saved -
--   send-return-status-email with its status ("pending", Pending Review).
--
-- Each call is queued with the change and sent once it commits; a failed
-- email never holds anything up.

CREATE OR REPLACE FUNCTION public.email_customer_refund_done()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'processed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'processed') THEN
    PERFORM public.invoke_edge_function('send-order-email',
      jsonb_build_object('orderId', NEW.order_id, 'type', 'refunded', 'refundId', NEW.id));
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.email_customer_refund_done() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS email_customer_refund_done ON public.refunds;
CREATE TRIGGER email_customer_refund_done
  AFTER INSERT OR UPDATE OF status ON public.refunds
  FOR EACH ROW EXECUTE FUNCTION public.email_customer_refund_done();

CREATE OR REPLACE FUNCTION public.email_customer_credit_note()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.invoke_edge_function('send-order-email',
    jsonb_build_object('orderId', NEW.order_id, 'type', 'credit_note', 'creditNoteId', NEW.id));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.email_customer_credit_note() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS email_customer_credit_note ON public.credit_notes;
CREATE TRIGGER email_customer_credit_note
  AFTER INSERT ON public.credit_notes
  FOR EACH ROW EXECUTE FUNCTION public.email_customer_credit_note();

CREATE OR REPLACE FUNCTION public.email_customer_return_requested()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.invoke_edge_function('send-return-status-email',
    jsonb_build_object('returnRequestId', NEW.id, 'newStatus', NEW.status));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.email_customer_return_requested() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS email_customer_return_requested ON public.return_requests;
CREATE TRIGGER email_customer_return_requested
  AFTER INSERT ON public.return_requests
  FOR EACH ROW EXECUTE FUNCTION public.email_customer_return_requested();
