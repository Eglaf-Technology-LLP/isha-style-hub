-- One open Return & Refund per piece (4 Dec 2026). My Orders kept showing
-- the Return & Refund button after a request, and nothing on the server
-- stopped a second request for the same piece (a second tab, an old page).
-- A customer's new request is refused when any of its pieces is already in
-- a request that wasn't cancelled or rejected (prepare_return_request counts
-- open returns the same way). Admins and server code are not limited.
CREATE OR REPLACE FUNCTION public.refuse_duplicate_return_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
BEGIN
  IF public.has_role(auth.uid(), 'admin') OR coalesce(auth.role(), 'postgres') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  -- Two requests for the same order at once wait for each other here.
  PERFORM 1 FROM public.orders WHERE id = NEW.order_id FOR UPDATE;

  SELECT coalesce(e->>'product_title', 'This item') INTO v_title
  FROM jsonb_array_elements(coalesce(NEW.items, '[]'::jsonb)) AS e
  WHERE EXISTS (
    SELECT 1
    FROM public.return_requests r
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.items, '[]'::jsonb)) AS e2
    WHERE r.order_id = NEW.order_id
      AND r.status NOT IN ('cancelled', 'rejected')
      AND e2->>'order_item_id' = e->>'order_item_id')
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION '"%" already has a return request on this order.', v_title
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS refuse_duplicate_return_request_trigger ON public.return_requests;
CREATE TRIGGER refuse_duplicate_return_request_trigger
  BEFORE INSERT ON public.return_requests
  FOR EACH ROW EXECUTE FUNCTION public.refuse_duplicate_return_request();
