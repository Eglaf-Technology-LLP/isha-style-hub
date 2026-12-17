-- Checkout without signing in: the placed order goes to the account with
-- that EMAIL first, then the one with that mobile number, else a new
-- account with both (user, 17 Dec 2026: "agar no ko diya gya hai to email
-- ko de dijiye"). 20261216100000_guest_checkout checked the mobile number
-- first. It only matters when the email and the mobile number belong to
-- two different accounts: the order now goes to the email's account. Two
-- accounts are still never joined. auth.users keeps mobile numbers as
-- digits without "+" (919876543210). Server only.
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
      AND nullif(btrim(coalesce(_email, '')), '') IS NOT NULL
      AND lower(u.email) = lower(btrim(_email))
    UNION ALL
    SELECT u.id, 2
    FROM auth.users u
    WHERE u.deleted_at IS NULL
      AND NOT coalesce(u.is_anonymous, false)
      AND nullif(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), '') IS NOT NULL
      AND u.phone = regexp_replace(_phone, '\D', '', 'g')
  ) m
  ORDER BY m.rank
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.guest_checkout_account(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_checkout_account(text, text) TO service_role;
