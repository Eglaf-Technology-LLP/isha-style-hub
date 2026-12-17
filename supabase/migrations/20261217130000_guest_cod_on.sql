-- Cash on Delivery without signing in works like it does for signed-in
-- customers (user, 17 Dec 2026: "login par chalta hai waise chalne de").
-- 20261216100000_guest_checkout added the switch off by default; it is now
-- on by default and switched on. The switch stays (and the database still
-- checks it), so admins can turn guest COD off again if fake COD orders
-- come in: UPDATE platform_settings SET guest_cod_enabled = false.
-- Every other COD rule is the same for guests: boutique / product COD off,
-- made-to-order pieces, PIN codes the courier doesn't serve, the COD fee.

ALTER TABLE public.platform_settings
  ALTER COLUMN guest_cod_enabled SET DEFAULT true;

UPDATE public.platform_settings SET guest_cod_enabled = true WHERE NOT guest_cod_enabled;
