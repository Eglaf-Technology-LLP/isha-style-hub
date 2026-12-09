-- Search by SKU and boutique code (client, 8 Dec 2026).
--
-- The storefront search (header search box, search results page, category
-- pages) matches every word against `hay`. It held only the product name,
-- description and boutique name; now it also holds the product's SKU, each
-- variant's SKU (a colour or size can have its own) and the boutique code
-- (e.g. AB0012). The words are still matched anywhere in `hay`, so part of a
-- SKU finds it too.
--
-- Same columns and same rows as 20261129100000; only `hay` grows.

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
    lower(
      p.name || ' ' || coalesce(p.description, '') || ' ' || coalesce(v.name, '')
      || ' ' || coalesce(p.sku, '') || ' ' || coalesce(v.boutique_code, '') || ' ' || s.skus
    )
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
        FILTER (WHERE coalesce(nullif(pv.options ->> 'color', ''), nullif(pv.options ->> 'Color', '')) IS NOT NULL), '{}') AS colors,
      coalesce(string_agg(DISTINCT nullif(btrim(pv.sku), ''), ' '), '') AS skus
    FROM public.product_variants pv
    WHERE pv.product_id = p.id
  ) s
  WHERE p.is_active = true
    AND p.approval_status = 'approved'
$$;

-- Internal helper, as before: only the storefront_* functions call it.
REVOKE ALL ON FUNCTION public._storefront_live() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
