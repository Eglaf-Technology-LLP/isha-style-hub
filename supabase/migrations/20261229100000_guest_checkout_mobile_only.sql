-- Checkout without signing in: the placed order goes to the account with
-- that MOBILE NUMBER only, else a new account made with it - never by email
-- (client, 29 Dec 2026, point 6: an order placed on 22 Dec did not show in My
-- Orders when signing in with the mobile number). 20261217140000 checked the
-- email first, so the order went to the email's account when the email and
-- the mobile number belonged to two different accounts.
-- _email stays in the signature, unused, so the guest-checkout function
-- works before and after its own deploy. Orders already in an account are not
-- moved. auth.users keeps mobile numbers as digits without "+"
-- (919876543210). Server only.
CREATE OR REPLACE FUNCTION public.guest_checkout_account(_phone text, _email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT u.id
  FROM auth.users u
  WHERE u.deleted_at IS NULL
    AND NOT coalesce(u.is_anonymous, false)
    AND nullif(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), '') IS NOT NULL
    AND u.phone = regexp_replace(_phone, '\D', '', 'g')
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.guest_checkout_account(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_checkout_account(text, text) TO service_role;
