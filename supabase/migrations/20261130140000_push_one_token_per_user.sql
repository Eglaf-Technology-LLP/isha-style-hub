-- One FCM token per customer (the user's decision, 30 Nov 2026).
--
-- push_tokens kept one row per phone, so a customer could collect several
-- tokens, and an app deleted without signing out left its token behind
-- (send-push only removes it after FCM says it's dead). Now registering a
-- token replaces the customer's other tokens, and the database allows one
-- row per customer.
--
-- Trade-off, as decided: a customer signed in on two phones gets pushes only
-- on the one that opened the app last (every app start re-registers,
-- src/components/PushPrompt.tsx). A phone still moves to whoever signed in
-- on it last.

-- 1. Rows already there: keep each customer's newest token.
DELETE FROM public.push_tokens t
USING (
  SELECT token,
         row_number() OVER (
           PARTITION BY user_id
           ORDER BY updated_at DESC, created_at DESC, token
         ) AS rn
  FROM public.push_tokens
) d
WHERE t.token = d.token AND d.rn > 1;

-- 2. The database keeps it at one (replaces the plain user_id index).
CREATE UNIQUE INDEX IF NOT EXISTS push_tokens_one_per_user
  ON public.push_tokens (user_id);
DROP INDEX IF EXISTS public.idx_push_tokens_user_id;

-- 3. Registering replaces the customer's other tokens.
CREATE OR REPLACE FUNCTION public.register_push_token(_token text, _platform text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  IF coalesce(length(_token), 0) NOT BETWEEN 20 AND 4096
     OR _platform IS NULL OR _platform NOT IN ('android', 'ios') THEN
    RAISE EXCEPTION 'invalid push token';
  END IF;
  -- Two registrations of the same customer at once run one after the other.
  PERFORM pg_advisory_xact_lock(hashtext('push_tokens:' || auth.uid()::text));
  DELETE FROM public.push_tokens
  WHERE user_id = auth.uid() AND token <> _token;
  INSERT INTO public.push_tokens (token, user_id, platform)
  VALUES (_token, auth.uid(), _platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = excluded.user_id,
        platform = excluded.platform,
        updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;
