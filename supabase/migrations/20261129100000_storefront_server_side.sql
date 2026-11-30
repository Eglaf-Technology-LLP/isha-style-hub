-- The shop's catalogue served page by page (29 Nov 2026).
--
-- Until now every shop page downloaded every live product with all its
-- variants (704 pieces = 3.4 MB of JSON) and filtered, sorted and counted
-- them in the browser. That was slow on phones, cost egress on every visit,
-- and a shopper's query is stopped after 3 s (anon statement_timeout): the
-- full list was getting close to that (a 500 on /rest/v1/products, 29 Nov).
--
-- These functions do that work in the database and send only what is on
-- screen:
--   storefront_summary()  live categories and boutiques with piece counts
--                         and a cover photo, which boutiques sell in which
--                         category, whether anything is on sale (header,
--                         footer, home tiles, Boutiques page)
--   storefront_listing()  one page of a filtered, sorted listing, with the
--                         filter counts (category, boutique, search pages)
--   storefront_home()     the home page rows
--   storefront_related()  "More from <boutique>" / "You may also like"
--   storefront_cards()    given products by id (wishlist, recently viewed)
--
-- What a shopper may see is the rule of the "Anyone can view approved
-- products from approved vendors" policy: active, approved, from an
-- approved boutique. The functions are SECURITY DEFINER (no policy run row
-- by row) and apply that rule themselves, in _storefront_live() and
-- storefront_cards(). They return only the columns a product card uses.
--
-- The rules below match what the browser did before
-- (src/components/storefront/listing/useListing.ts, src/hooks/useStorefront.ts):
--   size / colour  options.size or options.Size (colour: color / Color)
--   in stock       any variant with stock > 0; no variants: stock_quantity > 0
--   can be ordered in stock, Made to Order, or sold-out sizes made to order
--   on sale        compare_at_price above price
--   search         every word of the search in name + description + boutique
--   featured       can be ordered, then has a photo, then newest

-- One row per live product, with what the filters and sorts need.
CREATE OR REPLACE FUNCTION public._storefront_live()
RETURNS TABLE (
  id uuid,
  category_id uuid,
  vendor_id uuid,
  price numeric,
  created_at timestamptz,
  made_to_order boolean,
  in_stock boolean,
  can_order boolean,
  on_sale boolean,
  discount numeric,
  has_photo boolean,
  cover text,
  has_video boolean,
  sizes text[],
  colors text[],
  hay text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.category_id,
    p.vendor_id,
    p.price,
    p.created_at,
    coalesce(p.made_to_order, false),
    s.in_stock,
    s.in_stock OR coalesce(p.made_to_order, false) OR p.sold_out_action = 'made_to_order',
    coalesce(p.compare_at_price > p.price, false),
    CASE WHEN p.compare_at_price > p.price AND p.compare_at_price > 0
      THEN (p.compare_at_price - p.price) / p.compare_at_price ELSE 0 END,
    coalesce(p.images[1], '') <> '',
    nullif(p.images[1], ''),
    p.video_url IS NOT NULL AND p.video_status = 'approved',
    s.sizes,
    s.colors,
    lower(p.name || ' ' || coalesce(p.description, '') || ' ' || coalesce(v.name, ''))
  FROM public.products p
  JOIN public.vendors v ON v.id = p.vendor_id AND v.status = 'approved'
  CROSS JOIN LATERAL (
    SELECT
      CASE WHEN count(pv.id) > 0
        THEN coalesce(bool_or(coalesce(pv.stock, 0) > 0), false)
        ELSE coalesce(p.stock_quantity, 0) > 0 END AS in_stock,
      coalesce(array_agg(DISTINCT coalesce(nullif(pv.options ->> 'size', ''), nullif(pv.options ->> 'Size', '')))
        FILTER (WHERE coalesce(nullif(pv.options ->> 'size', ''), nullif(pv.options ->> 'Size', '')) IS NOT NULL), '{}') AS sizes,
      coalesce(array_agg(DISTINCT coalesce(nullif(pv.options ->> 'color', ''), nullif(pv.options ->> 'Color', '')))
        FILTER (WHERE coalesce(nullif(pv.options ->> 'color', ''), nullif(pv.options ->> 'Color', '')) IS NOT NULL), '{}') AS colors
    FROM public.product_variants pv
    WHERE pv.product_id = p.id
  ) s
  WHERE p.is_active = true
    AND p.approval_status = 'approved'
$$;

-- Product cards for the given ids, in the order given (unknown, hidden or
-- repeated ids are left out). At most 100.
CREATE OR REPLACE FUNCTION public.storefront_cards(p_ids uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(c.card ORDER BY c.ord), '[]'::jsonb)
  FROM (
    SELECT DISTINCT ON (p.id)
      ids.ord,
      jsonb_build_object(
        'id', p.id,
        'category_id', p.category_id,
        'vendor_id', p.vendor_id,
        'name', p.name,
        'description', p.description,
        'price', p.price,
        'compare_at_price', p.compare_at_price,
        'sku', p.sku,
        'stock_quantity', p.stock_quantity,
        'is_active', p.is_active,
        'approval_status', p.approval_status,
        'images', coalesce(to_jsonb(p.images), '[]'::jsonb),
        'made_to_order', p.made_to_order,
        'sold_out_action', p.sold_out_action,
        'video_url', p.video_url,
        'video_status', p.video_status,
        'video_is_primary', p.video_is_primary,
        'video_position', p.video_position,
        'created_at', p.created_at
      ) || jsonb_build_object(
        'product_variants', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', pv.id,
            'name', pv.name,
            'price', pv.price,
            'product_value', pv.product_value,
            'sku', pv.sku,
            'stock', pv.stock,
            'options', pv.options,
            'image_url', pv.image_url,
            'images', pv.images
          ) ORDER BY pv.created_at, pv.id)
          FROM public.product_variants pv
          WHERE pv.product_id = p.id
        ), '[]'::jsonb),
        'vendor', jsonb_build_object('name', v.name, 'slug', v.slug)
      ) AS card
    FROM unnest((coalesce(p_ids, '{}'::uuid[]))[1:100]) WITH ORDINALITY AS ids(id, ord)
    JOIN public.products p ON p.id = ids.id AND p.is_active = true AND p.approval_status = 'approved'
    JOIN public.vendors v ON v.id = p.vendor_id AND v.status = 'approved'
    ORDER BY p.id, ids.ord
  ) c
$$;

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
    ), '[]'::jsonb)
  )
$$;

-- One page of a listing. p_scope_category: a category page's own category
-- (always in; p_categories add more). p_scope_vendor: a boutique page - only
-- its pieces, everywhere incl. the counts. Sorts: featured, newest,
-- price-asc, price-desc, discount. Each filter count leaves out its own
-- filter, so it shows what picking that option would give. The price range
-- is the whole scope's (the slider's ends).
CREATE OR REPLACE FUNCTION public.storefront_listing(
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
  p_with_facets boolean DEFAULT true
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
  hits AS MATERIALIZED (
    SELECT m.*, row_number() OVER (
      ORDER BY
        CASE WHEN p_sort = 'price-asc' THEN m.price END ASC,
        CASE WHEN p_sort = 'price-desc' THEN m.price END DESC,
        CASE WHEN p_sort = 'discount' THEN m.discount END DESC,
        CASE WHEN p_sort NOT IN ('newest', 'price-asc', 'price-desc', 'discount') THEN m.can_order END DESC,
        CASE WHEN p_sort NOT IN ('newest', 'price-asc', 'price-desc', 'discount') THEN m.has_photo END DESC,
        m.created_at DESC,
        m.id
    ) AS rn
    FROM m
    WHERE f_search AND f_cat AND f_boutique AND f_price AND f_size AND f_color AND f_avail AND f_stock AND f_sale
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

-- The home page rows: New arrivals (12 newest), Handpicked (12 at random
-- from the rest, or from everything when the rest is under 6), On sale (12
-- newest; the row shows from 4), Watch & shop (10 approved videos at random).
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
    'sale', public.storefront_cards(ARRAY(SELECT id FROM live WHERE on_sale ORDER BY created_at DESC, id LIMIT 12)),
    'sale_total', (SELECT count(*) FROM live WHERE on_sale),
    'reels', public.storefront_cards(ARRAY(SELECT id FROM live WHERE has_video ORDER BY random() LIMIT 10))
  )
$$;

-- Product page rows: "More from <boutique>" (its 12 newest other pieces)
-- and "You may also like": the same category (without the boutique row's
-- pieces when 4 or more are left), topped up with the newest pieces to 8+,
-- 12 at most.
CREATE OR REPLACE FUNCTION public.storefront_related(p_product uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category uuid;
  v_vendor uuid;
  v_from uuid[];
  v_same uuid[];
  v_fresh uuid[];
  v_similar uuid[];
BEGIN
  SELECT p.category_id, p.vendor_id INTO v_category, v_vendor FROM public.products p WHERE p.id = p_product;

  WITH live AS MATERIALIZED (SELECT id, category_id, vendor_id, created_at FROM public._storefront_live())
  SELECT
    ARRAY(SELECT id FROM live WHERE v_vendor IS NOT NULL AND vendor_id = v_vendor AND id <> p_product
          ORDER BY created_at DESC, id LIMIT 12),
    ARRAY(SELECT id FROM live WHERE v_category IS NOT NULL AND category_id = v_category AND id <> p_product
          ORDER BY created_at DESC, id)
  INTO v_from, v_same;

  v_fresh := ARRAY(SELECT x FROM unnest(v_same) WITH ORDINALITY u(x, o) WHERE x <> ALL (v_from) ORDER BY o);
  v_similar := CASE WHEN cardinality(v_fresh) >= 4 THEN v_fresh ELSE v_same END;
  IF cardinality(v_similar) < 8 THEN
    v_similar := v_similar || ARRAY(
      SELECT l.id FROM public._storefront_live() l
      WHERE l.id <> p_product AND l.id <> ALL (v_similar) AND l.id <> ALL (v_from)
      ORDER BY l.created_at DESC, l.id LIMIT 12);
  END IF;

  RETURN jsonb_build_object(
    'from_boutique', public.storefront_cards(v_from),
    'similar', public.storefront_cards(v_similar[1:12])
  );
END;
$$;

REVOKE ALL ON FUNCTION public._storefront_live() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.storefront_cards(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storefront_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storefront_listing(uuid, uuid, text, uuid[], uuid[], numeric, numeric, text[], text[], text, boolean, boolean, text, integer, integer, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storefront_home() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storefront_related(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_cards(uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_summary() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_listing(uuid, uuid, text, uuid[], uuid[], numeric, numeric, text[], text[], text, boolean, boolean, text, integer, integer, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_home() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_related(uuid) TO anon, authenticated;

-- PostgREST picks up the new functions straight away.
NOTIFY pgrst, 'reload schema';
