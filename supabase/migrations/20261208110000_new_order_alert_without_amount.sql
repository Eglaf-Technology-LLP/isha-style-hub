-- No amount when an order comes in (client, 8 Dec 2026).
--
-- The boutique's "New order received" alert said "Order #CFF7A6FB
-- (-₹418.66) is waiting to be confirmed." - the amount was the part's
-- payout (net_payable), which can even be negative. Nothing about money
-- belongs in the new-order alert: not on the bell, the Seller Dashboard's
-- new orders box, the phone push, nor the emails (send-vendor-order-email).
-- The admins' "Order #X for <boutique>." never had one.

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
  SELECT name INTO v_vendor_name FROM public.vendors WHERE id = vo.vendor_id;
  PERFORM public.notify_vendor_members(vo.vendor_id, 'new_order', 'New order received',
    format('Order %s is waiting to be confirmed.', public.order_ref(vo.order_id)),
    public.nlink('/vendor', 'orders', vo.id));
  PERFORM public.notify_admins('order', 'new_order', 'New order placed',
    format('Order %s for %s.', public.order_ref(vo.order_id), coalesce(v_vendor_name, 'a boutique')),
    public.nlink('/admin', 'orders', vo.id));
END;
$function$;

-- Alerts already sent lose the amount too, so the dashboard's new orders
-- box doesn't keep showing it (notifications push on INSERT only - nobody
-- is notified again).
UPDATE public.notifications
SET body = regexp_replace(body, '^(Order #[0-9A-Za-z]{8}) \(-?₹[^)]*\) (is waiting to be confirmed\.)$', '\1 \2')
WHERE type = 'new_order'
  AND body ~ '^Order #[0-9A-Za-z]{8} \(-?₹[^)]*\) is waiting to be confirmed\.$';
