-- Testing from a local copy of the site (client, 2 Dec 2026): the boutique's
-- new-order email links back to the site the order was placed from. The site
-- run on a developer's computer (npm run dev, http://localhost:8080) uses the
-- stage backend, whose emails linked to the stage website instead.
--
-- Checkout fills this only in a development build (import.meta.env.DEV),
-- with the page's own address; the stage and live websites never send it.
-- send-vendor-order-email uses it only when it is a localhost address
-- (src: _shared/urls.ts linkBase) - any other value is ignored, so a
-- customer can't put another website's link into a boutique's email.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS site_url text
    CHECK (site_url IS NULL OR (char_length(site_url) <= 100 AND site_url ~ '^https?://[^/?#]+$'));

COMMENT ON COLUMN public.orders.site_url IS
  'Site the order was placed from, filled only by a development build (localhost); the boutique''s email links there. Ignored unless localhost.';
