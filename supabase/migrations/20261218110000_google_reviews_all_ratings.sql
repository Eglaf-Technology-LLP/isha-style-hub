-- Google reviews on the home page: every review, not only 4 and 5 stars
-- (client, 18 Dec 2026: "saare reviews dikhao"). The 12 newest reviews of
-- any rating now come with storefront_home(), including ones with only
-- stars and no words. The rating and count were already over every review.
--
-- Only the 'google_reviews' key of storefront_home() changes; the rest is
-- copied from 20261218100000. CREATE OR REPLACE keeps the grants. The
-- partial index for 4 stars and up gives way to one on the date.

DROP INDEX IF EXISTS public.google_reviews_home_idx;
CREATE INDEX google_reviews_created_idx ON public.google_reviews (created_at DESC);

CREATE OR REPLACE FUNCTION public.storefront_home()
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH live AS MATERIALIZED (SELECT * FROM public._storefront_live()),
  newest AS MATERIALIZED (SELECT id, created_at FROM live ORDER BY created_at DESC, id LIMIT 12),
  rest AS MATERIALIZED (SELECT id FROM live WHERE id NOT IN (SELECT id FROM newest)),
  -- Each category's photos in a random order, pieces that can be ordered
  -- first: n = 1 is 'covers', n = 2 (else 1) is 'arch_covers'.
  picks AS MATERIALIZED (
    SELECT category_id, cover,
           row_number() OVER (PARTITION BY category_id ORDER BY can_order DESC, random()) AS n
    FROM live
    WHERE has_photo AND category_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'newest', public.storefront_cards(ARRAY(SELECT id FROM newest ORDER BY created_at DESC, id)),
    'handpicked', public.storefront_cards(ARRAY(
      SELECT id FROM (
        SELECT id FROM rest WHERE (SELECT count(*) FROM rest) >= 6
        UNION ALL
        SELECT id FROM live WHERE (SELECT count(*) FROM rest) < 6
      ) pool
      ORDER BY random() LIMIT 12
    )),
    -- On sale: the biggest discount first (whole per cent), pieces with the
    -- same discount in a random order. Pieces that can be ordered, then ones
    -- with a photo, before the rest.
    'sale', public.storefront_cards(ARRAY(
      SELECT id FROM live WHERE on_sale
      ORDER BY can_order DESC, has_photo DESC, round(discount * 100) DESC, random()
      LIMIT 12
    )),
    'sale_total', (SELECT count(*) FROM live WHERE on_sale),
    'reels', public.storefront_cards(ARRAY(SELECT id FROM live WHERE has_video ORDER BY random() LIMIT 10)),
    -- One random piece's photo per category ({category id: photo}), for the
    -- "Dressed for every moment" tiles; a piece that can be ordered if any.
    'covers', coalesce((
      SELECT jsonb_object_agg(category_id, cover) FROM picks WHERE n = 1
    ), '{}'::jsonb),
    -- Another random photo per category, for the "Shop by category" arches.
    'arch_covers', coalesce((
      SELECT jsonb_object_agg(a.category_id, a.cover)
      FROM (
        SELECT DISTINCT ON (category_id) category_id, cover
        FROM picks
        WHERE n <= 2
        ORDER BY category_id, n DESC
      ) a
    ), '{}'::jsonb),
    -- Google reviews (20261218100000, every rating since 20261218110000):
    -- the overall rating and count of all reviews, and the 12 newest
    -- reviews of any rating, with or without words. null until the first
    -- sync.
    'google_reviews', (
      SELECT jsonb_build_object(
        'rating', s.average_rating,
        'total', s.total_reviews,
        'maps_url', s.maps_url,
        'write_url', s.write_review_url,
        'reviews', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', r.review_id,
            'name', r.reviewer_name,
            'photo', r.reviewer_photo,
            'rating', r.rating,
            'text', r.comment,
            'photos', r.photos,
            'at', r.created_at
          ) ORDER BY r.created_at DESC)
          FROM (
            SELECT * FROM public.google_reviews
            ORDER BY created_at DESC
            LIMIT 12
          ) r
        ), '[]'::jsonb)
      )
      FROM public.google_review_summary s
      WHERE s.total_reviews > 0
    )
  )
$$;
