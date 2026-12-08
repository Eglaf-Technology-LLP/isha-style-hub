-- The boutique's "New order received" alert with the order's own amounts,
-- clearly labelled (client, 8 Dec 2026; wording as Part 2, A27):
--
--   New order #0805D610 – Test Kurta Set – Mustard, L – Order value ₹2,100 · Your payout ₹1,217
--
-- whole rupees, taken when the order came in (the alert's text is stored,
-- so it never changes later). Replaces the amount-free text of
-- 20261208110000.
--
-- What was wrong before:
-- * ₹0 on Cash on Delivery orders: the alert went out from the
--   vendor_orders INSERT trigger, but checkout saves the order, then its
--   boutique parts, then the items, in separate requests - so the part had
--   no items and no payout yet. Now the alert waits for the items: it goes
--   out from the order_items INSERT (after the payout is worked out from
--   them), or when an online payment goes through, whichever makes the
--   order placed - and only once per part.
-- * A bare amount with no label: it was the boutique's payout, which on a
--   tiny test order (₹92-₹205) is below zero once the fees are taken.
--   Two such orders of the same piece showed the same -₹510.59, which looked
--   like another order's amount. Now "Order value" (this boutique's pieces,
--   as the customer pays for them) and "Your payout" are both named.
-- * An amount that rounds to ₹0 is left out rather than shown as ₹0.

-- The alert's text for one boutique part, from what is saved right now.
CREATE OR REPLACE FUNCTION public.new_order_alert_text(_vendor_order_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  vo record;
  it record;
  v_lines integer;
  v_options text;
  v_value numeric;
  v_amounts text;
  v_parts text[];
BEGIN
  SELECT id, order_id, subtotal, goods_value, net_payable, fees_computed_at
  INTO vo FROM public.vendor_orders WHERE id = _vendor_order_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_parts := ARRAY['New order ' || public.order_ref(vo.order_id)];

  -- The first piece, with its colour and size; "+ N more" for the others.
  SELECT product_title, color, size, quantity INTO it
  FROM public.order_items WHERE vendor_order_id = vo.id
  ORDER BY created_at, id LIMIT 1;
  SELECT count(*) INTO v_lines FROM public.order_items WHERE vendor_order_id = vo.id;
  IF nullif(btrim(it.product_title), '') IS NOT NULL THEN
    v_options := concat_ws(', ', nullif(btrim(it.color), ''), nullif(btrim(it.size), ''));
    v_parts := v_parts || (
      btrim(it.product_title)
      || CASE WHEN v_options <> '' THEN ' – ' || v_options ELSE '' END
      || CASE WHEN it.quantity > 1 THEN ' × ' || it.quantity ELSE '' END
      || CASE WHEN v_lines > 1 THEN ' + ' || (v_lines - 1) || ' more' ELSE '' END);
  END IF;

  -- Order value: this boutique's pieces as the customer pays for them
  -- (tax invoice lines, GST included, after any coupon); the items' sum
  -- until that is worked out. Your payout: what the boutique gets for them,
  -- as worked out now.
  v_value := coalesce(nullif(vo.goods_value, 0), vo.subtotal);
  v_amounts := concat_ws(' · ',
    CASE WHEN round(coalesce(v_value, 0)) > 0 THEN 'Order value ' || public.inr(round(v_value)) END,
    CASE WHEN vo.fees_computed_at IS NOT NULL AND round(coalesce(vo.net_payable, 0)) <> 0
         THEN 'Your payout ' || public.inr(round(vo.net_payable)) END);
  IF v_amounts <> '' THEN
    v_parts := v_parts || v_amounts;
  END IF;

  RETURN array_to_string(v_parts, ' – ');
END;
$function$;

REVOKE ALL ON FUNCTION public.new_order_alert_text(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.new_order_alert_text(uuid) TO service_role;

-- Tells the boutique and the admins about a new part - once, and only once
-- its items are saved (so the alert can name the piece and its amounts).
CREATE OR REPLACE FUNCTION public.announce_vendor_order(_vendor_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  vo record;
  v_vendor_name text;
BEGIN
  SELECT id, vendor_id, order_id INTO vo FROM public.vendor_orders WHERE id = _vendor_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  -- Not yet: checkout saves the items right after the part.
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE vendor_order_id = vo.id) THEN RETURN; END IF;
  -- Already told (the items' save and the payment can both get here).
  IF EXISTS (
    SELECT 1 FROM public.notifications
    WHERE type = 'new_order'
      AND link_url IN (public.nlink('/vendor', 'orders', vo.id), public.nlink('/admin', 'orders', vo.id))
  ) THEN
    RETURN;
  END IF;
  SELECT name INTO v_vendor_name FROM public.vendors WHERE id = vo.vendor_id;
  PERFORM public.notify_vendor_members(vo.vendor_id, 'new_order', 'New order received',
    public.new_order_alert_text(vo.id),
    public.nlink('/vendor', 'orders', vo.id));
  PERFORM public.notify_admins('order', 'new_order', 'New order placed',
    format('Order %s for %s.', public.order_ref(vo.order_id), coalesce(v_vendor_name, 'a boutique')),
    public.nlink('/admin', 'orders', vo.id));
END;
$function$;

-- A placed order's items are saved (Cash on Delivery: placed from the
-- start): announce their parts. Runs after the row triggers, so the payout
-- (recompute_fees_from_items) is already worked out. An online order is
-- announced when its payment goes through (announce_paid_online_order).
CREATE OR REPLACE FUNCTION public.announce_vendor_orders_from_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v record;
BEGIN
  FOR v IN
    SELECT DISTINCT vo.id
    FROM new_items ni
    JOIN public.vendor_orders vo ON vo.id = ni.vendor_order_id
    WHERE vo.status <> 'cancelled' AND public.order_id_is_placed(vo.order_id)
  LOOP
    PERFORM public.announce_vendor_order(v.id);
  END LOOP;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.announce_vendor_orders_from_items() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS announce_vendor_orders_from_items_trigger ON public.order_items;
CREATE TRIGGER announce_vendor_orders_from_items_trigger
  AFTER INSERT ON public.order_items
  REFERENCING NEW TABLE AS new_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.announce_vendor_orders_from_items();
