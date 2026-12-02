-- Pieces above the stock are made to order, the rest ship from stock
-- (client, 2 Dec 2026). With 2 in stock and 5 wanted, the order now has two
-- lines for that size: 2 from stock at the normal price and 3 made to order
-- with the extra charge and days. Before, the whole line became made to
-- order and all 5 paid the extra (20261118105000_sold_out_made_to_order).
--
-- The browser sends a size's line from stock before its made-to-order line
-- (src/lib/cartSplit.ts, Checkout). This version counts, for each line, the
-- stock that this order's earlier lines from stock already take from the
-- same size (or the product's own stock for a piece without sizes):
--   - a line from stock that no longer fits is refused with "just sold out"
--     or "only N left" when the boutique makes the size to order, so the
--     customer sees the split before paying (otherwise adjust_stock refuses
--     it, as before);
--   - a made-to-order line is refused while any of its pieces could still
--     come from stock, so nobody pays the extra for a piece in stock;
--   - at most 10 pieces per made-to-order line (the site's limit).
-- Everything else is as in 20261118105000.

CREATE OR REPLACE FUNCTION public.order_item_sold_out_made_to_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.products;
  v_asked boolean := NEW.sold_out_terms IS NOT NULL;
  v_variant uuid;
  v_stock integer;
  v_taken integer;
  v_avail integer;
  v_qty integer := coalesce(NEW.quantity, 1);
  v_base numeric;
  v_extra numeric;
  v_method text;
  v_what text;
BEGIN
  SELECT * INTO p FROM public.products WHERE id::text = NEW.product_id::text;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- A Made to Order listing: always made after the order, never from stock.
  IF p.made_to_order THEN
    NEW.made_to_order := true;
    NEW.sold_out_terms := NULL;
    NEW.sold_out_extra := 0;
    RETURN NEW;
  END IF;

  -- Server functions and the SQL editor keep what they wrote.
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  NEW.made_to_order := false;
  NEW.sold_out_terms := NULL;
  NEW.sold_out_extra := 0;

  -- The stock checkout will take from (adjust_stock): the variant's, or the
  -- product's own for a line without a real variant.
  IF NEW.variant_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT pv.id, pv.stock INTO v_variant, v_stock
    FROM public.product_variants pv
    WHERE pv.id = NEW.variant_id::uuid AND pv.product_id = p.id;
  END IF;
  IF v_variant IS NULL THEN
    v_stock := p.stock_quantity;
  END IF;

  -- What this order's earlier lines from stock already take from that stock
  -- (rows inserted before this one in the same statement are visible here).
  SELECT coalesce(sum(oi.quantity), 0) INTO v_taken
  FROM public.order_items oi
  WHERE oi.order_id = NEW.order_id
    AND NOT oi.made_to_order
    AND oi.product_id::text = NEW.product_id::text
    AND CASE
          WHEN v_variant IS NOT NULL THEN oi.variant_id::text = v_variant::text
          ELSE NOT EXISTS (
            SELECT 1 FROM public.product_variants pv2
            WHERE pv2.id::text = oi.variant_id::text AND pv2.product_id = p.id
          )
        END;
  v_avail := coalesce(v_stock, 0) - v_taken;

  v_what := format('"%s"', NEW.product_title)
    || CASE WHEN nullif(btrim(NEW.size), '') IS NOT NULL THEN ' in size ' || btrim(NEW.size) ELSE '' END;

  -- A line from stock.
  IF NOT v_asked THEN
    IF v_avail >= v_qty THEN
      RETURN NEW;
    END IF;
    -- Not enough stock and not made to order: refused when checkout takes
    -- the stock (adjust_stock), as before.
    IF p.sold_out_action IS DISTINCT FROM 'made_to_order' THEN
      RETURN NEW;
    END IF;
    IF v_avail > 0 THEN
      RAISE EXCEPTION 'Only % of % left in stock now. The boutique can make the rest - please check your cart and place the order again.', v_avail, v_what
        USING ERRCODE = 'check_violation';
    END IF;
    RAISE EXCEPTION '% has just sold out. The boutique can still make it for you - please check your cart and place the order again.', v_what
      USING ERRCODE = 'check_violation';
  END IF;

  -- A line asked to be made to order: only for pieces no stock is left for.
  IF v_avail >= v_qty THEN
    RAISE EXCEPTION '% is back in stock, so it no longer needs to be made to order - please check your cart and place the order again.', v_what
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_avail > 0 THEN
    RAISE EXCEPTION 'More of % is in stock now, so fewer pieces need to be made to order - please check your cart and place the order again.', v_what
      USING ERRCODE = 'check_violation';
  END IF;

  -- The boutique no longer makes it to order: a normal line, which
  -- adjust_stock refuses for lack of stock, as before.
  IF p.sold_out_action IS DISTINCT FROM 'made_to_order' THEN
    RETURN NEW;
  END IF;

  IF v_qty > 10 THEN
    RAISE EXCEPTION 'At most 10 pieces of % can be made to order in one order.', v_what
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT payment_method INTO v_method FROM public.orders WHERE id = NEW.order_id;
  IF v_method = 'cod' THEN
    RAISE EXCEPTION 'Cash on Delivery isn''t available for made-to-order pieces (%). Please pay online.', v_what
      USING ERRCODE = 'check_violation';
  END IF;

  -- The piece's own price, as price_order_item set it (less any
  -- customisation charge on top).
  v_base := NEW.price - coalesce(NEW.customisation_price, 0);
  v_extra := CASE
    WHEN p.sold_out_extra_pct IS NOT NULL THEN round(v_base * p.sold_out_extra_pct / 100)
    ELSE coalesce(p.sold_out_extra_amount, 0)
  END;

  NEW.made_to_order := true;
  NEW.sold_out_extra := v_extra;
  NEW.sold_out_terms := jsonb_build_object(
    'amount', p.sold_out_extra_amount,
    'pct', p.sold_out_extra_pct,
    'extra', v_extra,
    'days', p.sold_out_extra_days);
  NEW.price := round(NEW.price + v_extra, 2);
  -- Dispatch days (snapshot_order_item_prep_days) + the extra days: the
  -- boutique's ready-by date and the late reminders follow from this.
  NEW.prep_days := least(180, coalesce(NEW.prep_days, 0) + coalesce(p.sold_out_extra_days, 0));
  RETURN NEW;
END;
$$;
