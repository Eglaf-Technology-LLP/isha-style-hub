-- Customers delete their own account from the app (App Store Guideline
-- 5.1.1(v), Google Play account deletion). Called by the signed-in customer:
--   supabase.rpc('delete_my_account')
--
-- Deleted: the sign-in (auth.users), profile and roles (ON DELETE CASCADE),
-- saved addresses, wishlist, notifications, reviews and their images,
-- loyalty, membership and browsing data.
-- Kept, no longer linked to the account: orders (with their delivery
-- address), invoices, payments, refunds, returns, cancellations, wallet
-- ledger and complaints - tax, consumer-law and dispute records.
--
-- Refused (the app shows a message, nothing is changed):
--   business_account  admin / staff / boutique accounts (closed by the team)
--   active_orders     an order still confirmed / processing / shipped, or a
--                     pending one that is paid or COD
--   active_returns    a return pending / approved / picked up
--
-- One transaction: if any step fails, nothing is deleted.

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  t text;
  fk record;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '28000';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = uid AND role::text <> 'user')
     OR EXISTS (SELECT 1 FROM public.vendor_members WHERE user_id = uid)
     OR EXISTS (SELECT 1 FROM public.vendors WHERE owner_user_id = uid) THEN
    RAISE EXCEPTION 'business_account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.user_id = uid
      AND (
        o.order_status IN ('confirmed', 'processing', 'shipped')
        -- An unpaid online order is released by release-unpaid-orders, so it
        -- doesn't block; a paid or COD one is a real order.
        OR (o.order_status = 'pending'
            AND (o.payment_status = 'paid' OR o.payment_method = 'cod'))
      )
  ) THEN
    RAISE EXCEPTION 'active_orders';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.return_requests
    WHERE user_id = uid AND status IN ('pending', 'approved', 'picked_up')
  ) THEN
    RAISE EXCEPTION 'active_returns';
  END IF;

  -- Personal data keyed by user_id without a foreign key to auth.users.
  -- Guarded with to_regclass so a project missing one of them still works.
  FOREACH t IN ARRAY ARRAY[
    'saved_addresses', 'wishlists', 'notifications', 'recently_viewed',
    'product_comparisons', 'order_list_seen', 'loyalty_transactions',
    'loyalty_points', 'memberships', 'review_images', 'product_reviews'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING uid;
    END IF;
  END LOOP;

  -- Kept records that point at the user with no ON DELETE rule (for example
  -- order_cancellations.cancelled_by when the customer cancelled, refunds.
  -- initiated_by) would block the delete: unlink them. Found from the
  -- catalog so a column added later is covered too.
  FOR fk IN
    SELECT c.conrelid::regclass AS tbl, a.attname AS col
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
      AND c.confdeltype IN ('a', 'r')  -- NO ACTION / RESTRICT
      AND array_length(c.conkey, 1) = 1
      AND c.connamespace <> 'auth'::regnamespace
  LOOP
    EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', fk.tbl, fk.col, fk.col)
      USING uid;
  END LOOP;

  -- profiles, user_roles: CASCADE. orders, wallet_transactions, complaints,
  -- stock_movements: SET NULL. Sessions and identities go with the user.
  DELETE FROM auth.users WHERE id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
