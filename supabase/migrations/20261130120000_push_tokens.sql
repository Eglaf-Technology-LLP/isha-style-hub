-- Push notifications for the mobile app (Firebase Cloud Messaging). Every
-- notice that lands in someone's bell (public.notifications) is also sent
-- to the phones they are signed in on: a trigger calls the send-push edge
-- function, which sends it through FCM. The existing notify_* triggers and
-- edge functions don't change - they keep writing the bell, push follows.
--
-- Needs, per project:
-- - edge function send-push, deployed;
-- - its secret FIREBASE_SERVICE_ACCOUNT: Firebase console (project
--   "allboutiqs") > Project settings > Service accounts > Generate new
--   private key, the whole JSON file as the value;
-- - the Vault secrets project_url / service_role_key that
--   invoke_edge_function already uses.
-- See docs/PUSH-NOTIFICATIONS.md.

-- ---------- the phones ----------
-- One row per phone (its FCM registration token). A phone belongs to
-- whoever signed in on it last.
CREATE TABLE IF NOT EXISTS public.push_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user_id ON public.push_tokens(user_id);

-- No direct client access: the app goes through the two functions below,
-- send-push reads with the service role.
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_tokens FROM anon, authenticated;

-- Signed in on this phone: its notices go to this account from now on (a
-- phone someone else signed out of while offline moves over too).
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

-- Signing out: this phone stops getting the account's notices.
CREATE OR REPLACE FUNCTION public.unregister_push_token(_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.push_tokens WHERE token = _token AND user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.unregister_push_token(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.unregister_push_token(text) TO authenticated;

-- ---------- every new bell notice -> send-push ----------
-- Only for someone with a phone registered, so boutique and admin notices
-- (website only) don't call it. A push problem must never undo the order
-- step that wrote the notice, so any error here is only a warning.
CREATE OR REPLACE FUNCTION public.push_new_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.push_tokens WHERE user_id = NEW.user_id) THEN
    BEGIN
      PERFORM public.invoke_edge_function('send-push', jsonb_build_object('notification_id', NEW.id));
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'push_new_notification: send-push not called for %: %', NEW.id, SQLERRM;
    END;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.push_new_notification() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS push_new_notification_trigger ON public.notifications;
CREATE TRIGGER push_new_notification_trigger
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.push_new_notification();
