-- Home "Shop by category" (client, 30 Nov 2026): a category with no image of
-- its own shows a random piece's photo, new on every refresh. It was the
-- newest piece's photo (storefront_summary).
--
-- storefront_home() now also returns 'arch_covers': {category id: photo}, a
-- second random pick per category. Four categories are in both "Shop by
-- category" and "Dressed for every moment" (which uses 'covers'), so the
-- second pick keeps the same photo from showing twice on the page; a
-- category with a single photo gets that one in both.
--
-- 'covers' is picked exactly as before (a piece that can be ordered, if
-- any, at random), now from the shared `picks` list. Every other key is
-- unchanged, and a frontend that doesn't read 'arch_covers' works as before.
-- Same call - no extra request. CREATE OR REPLACE keeps the grants.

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
    ), '{}'::jsonb)
  )
$$;
