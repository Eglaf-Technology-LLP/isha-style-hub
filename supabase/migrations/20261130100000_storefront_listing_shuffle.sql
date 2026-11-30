-- "Featured" in a new random order on every page load, without one brand
-- in a row (client, 30 Nov 2026).
--
-- storefront_listing() gets p_seed: the shop sends a new random seed each
-- time the site is loaded (a refresh), and the same seed for "Load more", so
-- the next 24 are the pieces not shown yet, in the same shuffled order.
-- With a seed, Featured keeps its groups (can be ordered first, then pieces
-- with a photo) and inside each group deals the boutiques out like cards:
-- one piece from every boutique per round, in a random boutique order each
-- round, each boutique's pieces in random order. A boutique's own page
-- (p_scope_vendor) and the other sorts ignore the seed and stay as they were.
-- Without a seed (older pages) Featured is unchanged.
--
-- The old function (16 arguments) is dropped and created again with the
-- 17th, so there is one storefront_listing; every call that worked before
-- still works (p_seed defaults to NULL).

DROP FUNCTION IF EXISTS public.storefront_listing(uuid, uuid, text, uuid[], uuid[], numeric, numeric, text[], text[], text, boolean, boolean, text, integer, integer, boolean);

CREATE FUNCTION public.storefront_listing(
  p_scope_category uuid DEFAULT NULL,
  p_scope_vendor uuid DEFAULT NULL,
  p_search text DEFAULT '',
  p_categories uuid[] DEFAULT '{}',
  p_boutiques uuid[] DEFAULT '{}',
  p_min numeric DEFAULT NULL,
  p_max numeric DEFAULT NULL,
  p_sizes text[] DEFAULT '{}',
  p_colors text[] DEFAULT '{}',
  p_availability text DEFAULT 'all',
  p_in_stock boolean DEFAULT false,
  p_sale boolean DEFAULT false,
  p_sort text DEFAULT 'featured',
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0,
  p_with_facets boolean DEFAULT true,
  p_seed text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_words text[] := CASE WHEN coalesce(btrim(p_search), '') = '' THEN '{}'::text[]
                         ELSE regexp_split_to_array(lower(btrim(p_search)), '\s+') END;
  v_allowed uuid[] := CASE WHEN p_scope_category IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_scope_category] END
                      || coalesce(p_categories, '{}'::uuid[]);
  v_boutiques uuid[] := coalesce(p_boutiques, '{}'::uuid[]);
  v_sizes text[] := coalesce(p_sizes, '{}'::text[]);
  v_colors text[] := coalesce(p_colors, '{}'::text[]);
  v_limit integer := least(greatest(coalesce(p_limit, 24), 0), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  -- Shuffled "Featured": a seed was sent, the sort is Featured and this is
  -- not a boutique's own page.
  v_shuffle boolean := coalesce(p_seed, '') <> ''
                       AND coalesce(p_sort, 'featured') NOT IN ('newest', 'price-asc', 'price-desc', 'discount')
                       AND p_scope_vendor IS NULL;
  v_seed text := coalesce(p_seed, '');
  v_result jsonb;
BEGIN
  WITH live AS MATERIALIZED (
    SELECT l.* FROM public._storefront_live() l
    WHERE p_scope_vendor IS NULL OR l.vendor_id = p_scope_vendor
  ),
  m AS MATERIALIZED (
    SELECT l.*,
      (cardinality(v_words) = 0 OR NOT EXISTS (SELECT 1 FROM unnest(v_words) w WHERE strpos(l.hay, w) = 0)) AS f_search,
      (cardinality(v_allowed) = 0 OR l.category_id = ANY (v_allowed)) AS f_cat,
      (cardinality(v_boutiques) = 0 OR l.vendor_id = ANY (v_boutiques)) AS f_boutique,
      ((p_min IS NULL OR l.price >= p_min) AND (p_max IS NULL OR l.price <= p_max)) AS f_price,
      (cardinality(v_sizes) = 0 OR l.sizes && v_sizes) AS f_size,
      (cardinality(v_colors) = 0 OR l.colors && v_colors) AS f_color,
      (CASE p_availability WHEN 'ready' THEN NOT l.made_to_order
                           WHEN 'made-to-order' THEN l.made_to_order
                           ELSE true END) AS f_avail,
      (NOT coalesce(p_in_stock, false) OR l.in_stock) AS f_stock,
      (NOT coalesce(p_sale, false) OR l.on_sale) AS f_sale
    FROM live l
  ),
  -- turn: the piece's place among its boutique's pieces in the same group
  -- (can be ordered / has a photo), in this seed's random order. Sorting by
  -- turn deals the boutiques out one piece each per round.
  dealt AS MATERIALIZED (
    SELECT m.*,
      CASE WHEN v_shuffle THEN row_number() OVER (
        PARTITION BY m.can_order, m.has_photo, m.vendor_id
        ORDER BY md5(v_seed || ':' || m.id::text)
      ) END AS turn
    FROM m
    WHERE f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_avail AND f_stock AND f_sale
  ),
  hits AS MATERIALIZED (
    SELECT d.*, row_number() OVER (
      ORDER BY
        CASE WHEN p_sort = 'price-asc' THEN d.price END ASC,
        CASE WHEN p_sort = 'price-desc' THEN d.price END DESC,
        CASE WHEN p_sort = 'discount' THEN d.discount END DESC,
        CASE WHEN p_sort NOT IN ('newest', 'price-asc', 'price-desc', 'discount') THEN d.can_order END DESC,
        CASE WHEN p_sort NOT IN ('newest', 'price-asc', 'price-desc', 'discount') THEN d.has_photo END DESC,
        d.turn ASC,
        CASE WHEN v_shuffle THEN md5(v_seed || ':' || d.turn::text || ':' || d.vendor_id::text) END ASC,
        d.created_at DESC,
        d.id
    ) AS rn
    FROM dealt d
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM hits),
    'items', public.storefront_cards(ARRAY(
      SELECT h.id FROM hits h WHERE h.rn > v_offset AND h.rn <= v_offset + v_limit ORDER BY h.rn
    )),
    'facets', CASE WHEN NOT coalesce(p_with_facets, true) THEN NULL ELSE jsonb_build_object(
      'categories', (
        SELECT coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) FROM (
          SELECT category_id AS k, count(*) AS n FROM m
          WHERE category_id IS NOT NULL
            AND f_search AND f_boutique AND f_price AND f_size AND f_color AND f_avail AND f_stock AND f_sale
          GROUP BY category_id
        ) x),
      'boutiques', (
        SELECT coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) FROM (
          SELECT vendor_id AS k, count(*) AS n FROM m
          WHERE vendor_id IS NOT NULL
            AND f_search AND f_cat AND f_price AND f_size AND f_color AND f_avail AND f_stock AND f_sale
          GROUP BY vendor_id
        ) x),
      'sizes', (
        SELECT coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) FROM (
          SELECT s AS k, count(*) AS n FROM m, unnest(m.sizes) AS s
          WHERE f_search AND f_cat AND f_boutique AND f_price AND f_color AND f_avail AND f_stock AND f_sale
          GROUP BY s
        ) x),
      'colors', (
        SELECT coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) FROM (
          SELECT c AS k, count(*) AS n FROM m, unnest(m.colors) AS c
          WHERE f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_avail AND f_stock AND f_sale
          GROUP BY c
        ) x),
      'ready', (SELECT count(*) FROM m WHERE NOT made_to_order
                  AND f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_stock AND f_sale),
      'made_to_order', (SELECT count(*) FROM m WHERE made_to_order
                  AND f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_stock AND f_sale),
      'in_stock', (SELECT count(*) FROM m WHERE in_stock
                  AND f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_avail AND f_sale),
      'sale', (SELECT count(*) FROM m WHERE on_sale
                  AND f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_avail AND f_stock),
      'price_min', (SELECT coalesce(min(price), 0) FROM live),
      'price_max', (SELECT coalesce(max(price), 0) FROM live)
    ) END
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.storefront_listing(uuid, uuid, text, uuid[], uuid[], numeric, numeric, text[], text[], text, boolean, boolean, text, integer, integer, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_listing(uuid, uuid, text, uuid[], uuid[], numeric, numeric, text[], text[], text, boolean, boolean, text, integer, integer, boolean, text) TO anon, authenticated;
