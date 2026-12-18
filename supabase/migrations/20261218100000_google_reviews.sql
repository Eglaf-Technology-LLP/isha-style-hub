-- Google reviews on the home page (client, 18 Dec 2026): what customers write
-- about AllBoutiqs on Google - who wrote it, what they wrote, the stars and
-- any photos they added - plus the overall rating and the number of reviews.
--
-- The edge function google-reviews-sync copies them here from the Google
-- Business Profile API every 3 hours (cron at the end). Until its Google
-- secrets are set it does nothing, these tables stay empty and the home
-- page section stays hidden. Setup: supabase/live-setup/GOOGLE_REVIEWS.md.
--
-- storefront_home() gains one key, 'google_reviews' - same call, no extra
-- request. Every other key is unchanged (copied from 20261130130000), and a
-- frontend that doesn't read the new key works as before. CREATE OR REPLACE
-- keeps the grants.

-- One row per Google review, written only by google-reviews-sync.
CREATE TABLE public.google_reviews (
  review_id text PRIMARY KEY,
  reviewer_name text NOT NULL,
  reviewer_photo text,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  -- What the customer wrote (Google's own translation taken out).
  comment text NOT NULL DEFAULT '',
  -- The photos and videos they added:
  -- [{"thumb": photo url, "video": video url or null, "label": text or null}]
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- AllBoutiqs' reply on Google, if any.
  reply text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  -- The run that last saw it; older rows are gone from Google.
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX google_reviews_home_idx ON public.google_reviews (created_at DESC) WHERE rating >= 4;

-- The profile's totals as Google gives them (all reviews, any rating), and
-- how the last run went. A single row.
CREATE TABLE public.google_review_summary (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- accounts/<id>/locations/<id>
  location text,
  business_name text,
  average_rating numeric(3, 2),
  total_reviews integer NOT NULL DEFAULT 0,
  maps_url text,
  write_review_url text,
  synced_at timestamptz,
  last_error text,
  last_error_at timestamptz
);

-- Read through storefront_home() only; written by the edge function with
-- the service role.
ALTER TABLE public.google_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_review_summary ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.google_reviews, public.google_review_summary FROM anon, authenticated;

CREATE POLICY "Admins read Google reviews" ON public.google_reviews
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins read the Google review summary" ON public.google_review_summary
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.google_reviews, public.google_review_summary TO authenticated;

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
    -- Google reviews (20261218100000): the overall rating and count of all
    -- reviews, and the 12 newest 4- and 5-star ones that have words or
    -- photos. null until the first sync.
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
            WHERE rating >= 4 AND (comment <> '' OR jsonb_array_length(photos) > 0)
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

-- Every 3 hours (at 10 past). Does nothing until the Google secrets are set.
SELECT cron.schedule('google-reviews-sync', '10 */3 * * *', $$SELECT public.invoke_edge_function('google-reviews-sync', '{}'::jsonb);$$);
