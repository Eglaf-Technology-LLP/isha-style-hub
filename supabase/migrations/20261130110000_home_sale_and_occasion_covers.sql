-- Home page, on every refresh (client, 30 Nov 2026):
-- - "On sale": a new random pick, the biggest discount first. It was the 12
--   newest sale pieces. Pieces with the same discount (whole per cent) come
--   in a random order; pieces that can be ordered, then ones with a photo,
--   before the rest.
-- - "Dressed for every moment": each tile shows a random piece of its
--   category. storefront_home() now also returns 'covers': one random
--   photo per category. Same call as before - no extra request.
-- The shop fetches storefront_home once per page load, so both change on a
-- refresh, not while the customer moves around the shop. Pages that don't
-- read 'covers' work as before.

CREATE OR REPLACE FUNCTION public.storefront_home()
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH live AS MATERIALIZED (SELECT * FROM public._storefront_live()),
  newest AS MATERIALIZED (SELECT id, created_at FROM live ORDER BY created_at DESC, id LIMIT 12),
  rest AS MATERIALIZED (SELECT id FROM live WHERE id NOT IN (SELECT id FROM newest))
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
      SELECT jsonb_object_agg(c.category_id, c.cover)
      FROM (
        SELECT DISTINCT ON (category_id) category_id, cover
        FROM live
        WHERE has_photo AND category_id IS NOT NULL
        ORDER BY category_id, can_order DESC, random()
      ) c
    ), '{}'::jsonb)
  )
$$;
