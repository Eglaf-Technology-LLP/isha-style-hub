-- One way to write an order number: #2A9947D7 (client, 8 Dec 2026).
--
-- The same order showed as "#2a9947d7" in "New order received" and as
-- "#2A9947D7" in the e-way bill messages. order_ref() - behind every
-- boutique and admin notification the database writes - cut the order id
-- to 8 characters in small letters, while the website, the customer's
-- notifications (upper(order_ref(...))), emails, invoice and courier label
-- use capitals. Now it gives capitals too, so all of them match
-- (src/lib/format.ts orderRef, supabase/functions/_shared/orderRef.ts).

CREATE OR REPLACE FUNCTION public.order_ref(_order_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT '#' || upper(left(_order_id::text, 8));
$$;

-- Notifications already sent: the same order number in capitals, so the
-- bell doesn't keep showing the old small-letter form. Only "#" followed by
-- exactly 8 hex characters is touched (notifications only fire their push
-- on INSERT, so nobody is notified again).
DO $$
DECLARE
  r record;
  m text;
  v_title text;
  v_body text;
BEGIN
  FOR r IN
    SELECT id, title, body
    FROM public.notifications
    WHERE title ~ '#[0-9a-f]{8}' OR body ~ '#[0-9a-f]{8}'
  LOOP
    v_title := r.title;
    v_body := r.body;
    FOR m IN
      SELECT DISTINCT (regexp_matches(coalesce(r.title, '') || ' ' || coalesce(r.body, ''), '#([0-9a-f]{8})(?![0-9A-Za-z])', 'g'))[1]
    LOOP
      IF m <> upper(m) THEN
        v_title := replace(v_title, '#' || m, '#' || upper(m));
        v_body := replace(v_body, '#' || m, '#' || upper(m));
      END IF;
    END LOOP;
    IF v_title IS DISTINCT FROM r.title OR v_body IS DISTINCT FROM r.body THEN
      UPDATE public.notifications SET title = v_title, body = v_body WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
