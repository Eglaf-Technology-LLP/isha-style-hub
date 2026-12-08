-- "How to measure" picture under each category's size chart (client, 8 Dec
-- 2026: "size chart ke baad how to measure ki image, category wise", web and
-- app). Admin > Categories uploads one per category (a drawing of the garment
-- with where each measurement is taken); the product page's Size guide shows
-- it under the table, above the written hints. Empty = no picture, as before.
--
-- The file is in the shop's media store like the category's own image
-- (folder categories/), so media-cleanup keeps it while this column names it
-- (media_text_columns reads every text column).
--
-- No new policy: categories are readable by everyone and written by admins
-- only (existing policies).

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS how_to_measure_image_url text;

COMMENT ON COLUMN public.categories.how_to_measure_image_url IS
  'Picture shown as "How to measure" under the size chart of this category''s products. Null = none.';
