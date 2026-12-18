-- AllBoutiqs' Google rating on the product page (client, 19 Dec 2026):
-- "AllBoutiqs is rated 4.6 on Google, 87 reviews" under Buy Now.
--
-- storefront_summary() gains one key, 'google_rating'. The header loads
-- storefront_summary on every shop page already (its menu), so the product
-- page needs no extra request. Every other key is unchanged (copied from
-- 20261129100000), and a frontend that doesn't read the new key works as
-- before. CREATE OR REPLACE keeps the grants.

CREATE OR REPLACE FUNCTION public.storefront_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH live AS MATERIALIZED (SELECT * FROM public._storefront_live())
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM live),
    'has_sale', EXISTS (SELECT 1 FROM live WHERE on_sale),
    -- Cover: the newest piece's first photo.
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.category_id, 'pieces', c.pieces, 'cover', c.cover))
      FROM (
        SELECT category_id, count(*) AS pieces,
          (array_agg(cover ORDER BY created_at DESC) FILTER (WHERE has_photo))[1] AS cover
        FROM live WHERE category_id IS NOT NULL
        GROUP BY category_id
      ) c
    ), '[]'::jsonb),
    'boutiques', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', b.vendor_id, 'pieces', b.pieces, 'cover', b.cover, 'categories', b.categories))
      FROM (
        SELECT vendor_id, count(*) AS pieces,
          (array_agg(cover ORDER BY created_at DESC) FILTER (WHERE has_photo))[1] AS cover,
          coalesce(array_agg(DISTINCT category_id) FILTER (WHERE category_id IS NOT NULL), '{}') AS categories
        FROM live
        GROUP BY vendor_id
      ) b
    ), '[]'::jsonb),
    -- AllBoutiqs' Google rating (20261219100000), for the badge on the
    -- product page: the rating and count of all its Google reviews and the
    -- Google Maps link. null until the first sync from Google.
    'google_rating', (
      SELECT jsonb_build_object('rating', s.average_rating, 'total', s.total_reviews, 'maps_url', s.maps_url)
      FROM public.google_review_summary s
      WHERE s.total_reviews > 0 AND s.average_rating IS NOT NULL
    )
  )
$$;
