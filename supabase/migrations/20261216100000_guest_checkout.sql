-- Checkout without the Sign-in page (client, 15 Dec 2026, point 1 URGENT).
--
-- A shopper who isn't signed in checks out in a temporary anonymous Supabase
-- session (supabase.auth.signInAnonymously): the checkout code, the RLS on
-- orders and every price / stock rule stay exactly as they are. Once the
-- order is placed (paid online, or Cash on Delivery when allowed), the
-- guest-checkout edge function moves it into the shopper's real account -
-- the one with that mobile number first, else that email, else a new one -
-- WITHOUT signing them in. They see it later in My Orders after an OTP
-- sign-in, as before. Nobody is ever signed in to an existing account
-- without a code: that would let anyone open another person's account by
-- typing their mobile number.
--
-- The anonymous session may place orders and nothing else (section 4).

-- ---------------------------------------------------------------------------
-- 1. A guest checkout session
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_guest_session()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

-- ---------------------------------------------------------------------------
-- 2. Settings and order columns
-- ---------------------------------------------------------------------------
-- Cash on Delivery for shoppers who aren't signed in: off until the client
-- decides (proposal of 16 Dec 2026, decision 2 - our suggestion: online only).
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS guest_cod_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.orders
  -- Placed without signing in (set by the server, never by the browser).
  ADD COLUMN IF NOT EXISTS guest_checkout boolean NOT NULL DEFAULT false,
  -- When guest-checkout moved it into the shopper's account.
  ADD COLUMN IF NOT EXISTS guest_attached_at timestamptz,
  -- The Terms & Conditions ticked on the checkout page, as a record on the
  -- order (an existing account's own saved choices are never changed).
  ADD COLUMN IF NOT EXISTS terms_version text,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS marketing_opt_in boolean;

CREATE INDEX IF NOT EXISTS orders_guest_checkout_created_idx
  ON public.orders (created_at) WHERE guest_checkout;

-- ---------------------------------------------------------------------------
-- 3. What a guest order must carry
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_guest_checkout_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mobile text := right(regexp_replace(coalesce(NEW.customer_phone, ''), '\D', '', 'g'), 10);
  v_recent integer;
BEGIN
  IF NOT public.is_guest_session() THEN
    -- A signed-in customer can't mark an order as a guest's.
    IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
      NEW.guest_checkout := false;
      NEW.guest_attached_at := NULL;
      NEW.terms_accepted_at := CASE WHEN NEW.terms_version IS NULL THEN NULL ELSE now() END;
    END IF;
    RETURN NEW;
  END IF;

  NEW.guest_checkout := true;
  NEW.guest_attached_at := NULL;
  IF coalesce(btrim(NEW.terms_version), '') = '' THEN
    RAISE EXCEPTION 'Please accept the Terms and Conditions to place your order.';
  END IF;
  NEW.terms_accepted_at := now();
  NEW.marketing_opt_in := coalesce(NEW.marketing_opt_in, false);

  IF NEW.payment_method = 'wallet' THEN
    RAISE EXCEPTION 'Please sign in to pay from your wallet.';
  END IF;
  IF NEW.payment_method = 'cod'
     AND NOT coalesce((SELECT guest_cod_enabled FROM public.platform_settings LIMIT 1), false) THEN
    RAISE EXCEPTION 'Please sign in with a one-time code to pay by Cash on Delivery.';
  END IF;

  -- The account is found by these two, so both must be real.
  IF v_mobile !~ '^[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Please enter a valid 10-digit mobile number.';
  END IF;
  IF coalesce(NEW.customer_email, '') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address.';
  END IF;

  -- Fake or prank orders: at most 6 an hour per mobile number and per
  -- checkout session (a failed payment and a retry count too).
  SELECT count(*) INTO v_recent
  FROM public.orders o
  WHERE o.guest_checkout
    AND o.created_at > now() - interval '1 hour'
    AND right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10) = v_mobile;
  IF v_recent >= 6 THEN
    RAISE EXCEPTION 'Too many orders with this mobile number in the last hour. Please try again later, or sign in.';
  END IF;
  SELECT count(*) INTO v_recent
  FROM public.orders o
  WHERE o.user_id = auth.uid() AND o.created_at > now() - interval '1 hour';
  IF v_recent >= 6 THEN
    RAISE EXCEPTION 'Too many orders in the last hour. Please try again later, or sign in.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_guest_checkout_order_trigger ON public.orders;
CREATE TRIGGER guard_guest_checkout_order_trigger
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_guest_checkout_order();

-- ---------------------------------------------------------------------------
-- 4. A guest session places orders and nothing else
-- ---------------------------------------------------------------------------
-- Anyone can get an anonymous session straight from the Auth API, and it
-- has the "authenticated" role, so every write a signed-in customer may make
-- is closed to it here. Reading stays as it is (the catalogue, its own
-- order). Orders, their items, boutique parts and payment rows stay open:
-- that is the checkout. Its delivery address is saved by attach_guest_order.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'memberships', 'product_reviews', 'review_images', 'referrals', 'return_requests',
    'saved_addresses', 'wishlists', 'recently_viewed', 'product_comparisons', 'profiles',
    'notifications', 'order_list_seen', 'newsletter_subscribers'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS "Guest checkout sessions add nothing" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Guest checkout sessions change nothing" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Guest checkout sessions delete nothing" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Guest checkout sessions add nothing" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_guest_session())', t);
    EXECUTE format(
      'CREATE POLICY "Guest checkout sessions change nothing" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_guest_session())', t);
    EXECUTE format(
      'CREATE POLICY "Guest checkout sessions delete nothing" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.is_guest_session())', t);
  END LOOP;
END;
$$;

-- No uploads either (avatars, seller documents, customisation photos).
DROP POLICY IF EXISTS "Guest checkout sessions upload nothing" ON storage.objects;
DROP POLICY IF EXISTS "Guest checkout sessions change no files" ON storage.objects;
DROP POLICY IF EXISTS "Guest checkout sessions delete no files" ON storage.objects;
CREATE POLICY "Guest checkout sessions upload nothing" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_guest_session());
CREATE POLICY "Guest checkout sessions change no files" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_guest_session());
CREATE POLICY "Guest checkout sessions delete no files" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.is_guest_session());

-- Seller sign-up runs inside submit_vendor_application (SECURITY DEFINER,
-- so the policies above don't reach it): refused at the tables.
CREATE OR REPLACE FUNCTION public.refuse_guest_checkout_session()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_guest_session() THEN
    RAISE EXCEPTION 'Please sign in first.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS refuse_guest_checkout_session_trigger ON public.vendors;
CREATE TRIGGER refuse_guest_checkout_session_trigger
  BEFORE INSERT ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION public.refuse_guest_checkout_session();
DROP TRIGGER IF EXISTS refuse_guest_checkout_session_trigger ON public.vendor_members;
CREATE TRIGGER refuse_guest_checkout_session_trigger
  BEFORE INSERT ON public.vendor_members
  FOR EACH ROW EXECUTE FUNCTION public.refuse_guest_checkout_session();

-- ---------------------------------------------------------------------------
-- 5. Which account a guest order goes to
-- ---------------------------------------------------------------------------
-- The mobile number decides first (customers open My Orders with mobile +
-- OTP), then the email. Two accounts are never joined. auth.users keeps
-- mobile numbers as digits without "+" (919876543210). Server only.
CREATE OR REPLACE FUNCTION public.guest_checkout_account(_phone text, _email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT m.id
  FROM (
    SELECT u.id, 1 AS rank
    FROM auth.users u
    WHERE u.deleted_at IS NULL
      AND NOT coalesce(u.is_anonymous, false)
      AND nullif(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), '') IS NOT NULL
      AND u.phone = regexp_replace(_phone, '\D', '', 'g')
    UNION ALL
    SELECT u.id, 2
    FROM auth.users u
    WHERE u.deleted_at IS NULL
      AND NOT coalesce(u.is_anonymous, false)
      AND nullif(btrim(coalesce(_email, '')), '') IS NOT NULL
      AND lower(u.email) = lower(btrim(_email))
  ) m
  ORDER BY m.rank
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.guest_checkout_account(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_checkout_account(text, text) TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Moving a placed guest order into the account
-- ---------------------------------------------------------------------------
-- Returns 'attached', 'already' (done before) or 'skipped' (not a guest
-- order, or no longer held by its checkout session). _new_account: the
-- account was just made for this order, so it also takes the order's
-- Terms acceptance, promotional choice and mobile number. Server only.
CREATE OR REPLACE FUNCTION public.attach_guest_order(_order_id uuid, _user_id uuid, _new_account boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  o public.orders%ROWTYPE;
  v_guest uuid;
  v_addr jsonb;
  v_mobile text;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR NOT o.guest_checkout THEN
    RETURN 'skipped';
  END IF;
  IF o.guest_attached_at IS NOT NULL THEN
    RETURN 'already';
  END IF;
  v_guest := o.user_id;
  IF v_guest IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_guest AND is_anonymous) THEN
    RETURN 'skipped';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = _user_id AND NOT coalesce(is_anonymous, false) AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'attach_guest_order: account % not found', _user_id;
  END IF;

  -- No status changes here, so no email, SMS or invoice goes out again.
  UPDATE public.orders SET user_id = _user_id, guest_attached_at = now() WHERE id = _order_id;
  -- The bell ("Order placed") and any wallet credit on this order go along.
  UPDATE public.notifications
    SET user_id = _user_id
    WHERE user_id = v_guest AND link_url LIKE '%' || _order_id::text || '%';
  UPDATE public.wallet_transactions
    SET user_id = _user_id
    WHERE user_id = v_guest AND order_id = _order_id;

  -- The delivery address, for next time: added unless the account has it
  -- already, and the main address only when the account has none.
  v_addr := coalesce(o.shipping_address, '{}'::jsonb);
  v_mobile := right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10);
  IF coalesce(btrim(v_addr ->> 'address_line1'), '') <> '' AND NOT EXISTS (
    SELECT 1 FROM public.saved_addresses a
    WHERE a.user_id = _user_id
      AND lower(btrim(a.full_name)) = lower(btrim(coalesce(o.customer_name, '')))
      AND right(regexp_replace(a.phone, '\D', '', 'g'), 10) = v_mobile
      AND lower(btrim(a.address_line_1)) = lower(btrim(v_addr ->> 'address_line1'))
      AND lower(btrim(coalesce(a.address_line_2, ''))) = lower(btrim(coalesce(v_addr ->> 'address_line2', '')))
      AND lower(btrim(a.city)) = lower(btrim(coalesce(v_addr ->> 'city', '')))
      AND btrim(a.pincode) = btrim(coalesce(v_addr ->> 'pincode', ''))
  ) THEN
    INSERT INTO public.saved_addresses
      (user_id, label, full_name, phone, address_line_1, address_line_2, city, state, pincode, is_default)
    VALUES (
      _user_id, '', btrim(coalesce(o.customer_name, '')), v_mobile,
      btrim(v_addr ->> 'address_line1'), nullif(btrim(coalesce(v_addr ->> 'address_line2', '')), ''),
      btrim(coalesce(v_addr ->> 'city', '')), btrim(coalesce(v_addr ->> 'state', '')), btrim(coalesce(v_addr ->> 'pincode', '')),
      NOT EXISTS (SELECT 1 FROM public.saved_addresses WHERE user_id = _user_id)
    );
  END IF;

  -- A profile with no name yet takes the one typed at checkout.
  INSERT INTO public.profiles (user_id) VALUES (_user_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.profiles
    SET full_name = btrim(o.customer_name)
    WHERE user_id = _user_id
      AND coalesce(btrim(full_name), '') = ''
      AND coalesce(btrim(o.customer_name), '') <> '';

  IF _new_account THEN
    PERFORM set_config('app.consent_write', 'on', true);
    UPDATE public.profiles SET
      phone = CASE WHEN coalesce(btrim(phone), '') = '' THEN v_mobile ELSE phone END,
      terms_accepted_at = coalesce(terms_accepted_at, o.terms_accepted_at),
      terms_version = CASE WHEN terms_accepted_at IS NULL THEN o.terms_version ELSE terms_version END,
      marketing_emails_opt_in = coalesce(o.marketing_opt_in, marketing_emails_opt_in),
      marketing_consent_at = CASE WHEN o.marketing_opt_in IS NULL THEN marketing_consent_at ELSE o.terms_accepted_at END
    WHERE user_id = _user_id;
    PERFORM set_config('app.consent_write', 'off', true);
  END IF;

  RETURN 'attached';
END;
$$;

REVOKE ALL ON FUNCTION public.attach_guest_order(uuid, uuid, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_guest_order(uuid, uuid, boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Old checkout sessions
-- ---------------------------------------------------------------------------
-- Anonymous users older than 7 days go, unless one of their orders is
-- placed and not yet moved to an account (guest-checkout's sweep retries
-- those). Their released checkouts keep the order, with no user (the
-- orders.user_id foreign key sets it to null).
CREATE OR REPLACE FUNCTION public.cleanup_guest_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  r record;
  v_deleted integer := 0;
BEGIN
  FOR r IN
    SELECT u.id
    FROM auth.users u
    WHERE u.is_anonymous
      AND u.created_at < now() - interval '7 days'
      AND NOT EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.user_id = u.id
          AND o.guest_attached_at IS NULL
          AND o.order_status <> 'cancelled'
          AND public.order_is_placed(o.payment_method, o.payment_status)
      )
    ORDER BY u.created_at
    LIMIT 1000
  LOOP
    BEGIN
      DELETE FROM auth.users WHERE id = r.id;
      v_deleted := v_deleted + 1;
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE WARNING 'cleanup_guest_sessions: kept % (%)', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_guest_sessions() FROM public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Schedules
-- ---------------------------------------------------------------------------
-- Every 10 minutes: placed guest orders still held by their checkout
-- session (the page was closed before it could hand them over, or the
-- payment came in later through the webhook) go into their accounts.
SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname IN ('guest-checkout-sweep', 'guest-session-cleanup');
SELECT cron.schedule('guest-checkout-sweep', '*/10 * * * *',
  $$SELECT public.invoke_edge_function('guest-checkout', '{"action":"sweep"}'::jsonb);$$);
-- Daily, 03:10 IST.
SELECT cron.schedule('guest-session-cleanup', '40 21 * * *', $$SELECT public.cleanup_guest_sessions();$$);
