-- Return & Refund only (user's decision, 4 Dec 2026): no exchange, and
-- "Report a problem" is taken off the customer's My Orders. A problem after
-- delivery is now a Return & Refund request.

-- ---------- "Order delivered" bell: point at Return & Refund ----------
-- Same words as UNBOXING_RULE in src/lib/problemReport.ts (also at checkout,
-- in the delivered email and on the warehouse packing slip). Replaces the
-- 20261127100000_problem_reports text, which sent customers to
-- "My orders › Report a problem".
CREATE OR REPLACE FUNCTION public.customer_delivered_notice(_ref text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT format('Your order %s was delivered. Please open your parcel within 24 hours of delivery and record an unboxing video – for any problem, request a Return & Refund in My Orders.', _ref);
$$;

-- ---------- A customer can't ask for an exchange any more ----------
-- The site only sends request_type 'return'; this refuses an exchange sent
-- straight to the API. Admins and server code (service role) are not
-- limited, and exchange requests made before today keep working.
CREATE OR REPLACE FUNCTION public.refuse_customer_exchange_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.request_type IS DISTINCT FROM 'exchange' THEN
    RETURN NEW;
  END IF;
  IF public.has_role(auth.uid(), 'admin') OR coalesce(auth.role(), 'postgres') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Exchanges are not offered. Please request a Return & Refund instead.'
    USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS refuse_customer_exchange_request_trigger ON public.return_requests;
CREATE TRIGGER refuse_customer_exchange_request_trigger
  BEFORE INSERT ON public.return_requests
  FOR EACH ROW EXECUTE FUNCTION public.refuse_customer_exchange_request();
