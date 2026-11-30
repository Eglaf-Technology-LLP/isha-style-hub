-- A second store banner for phones and the app (client, 30 Nov 2026).
--
-- banner_url is the wide one (about 2400 x 600 px) across the top of the
-- store page on computers and tablets. mobile_banner_url (about 1080 x 720
-- px, 3:2) takes its place on phones, and is the one an app should show.
-- Empty = phones keep using banner_url, as before.
--
-- Set by the boutique (Store settings) or by AllBoutiqs (Admin > Vendors >
-- Branding). protect_vendor_admin_fields only locks the admin fields, so a
-- boutique may change it. Read with the rest of the row under the existing
-- vendors policies. The nightly media-cleanup scans every text column
-- (media_text_columns), so photos in it count as in use with no change there.

ALTER TABLE public.vendors ADD COLUMN IF NOT EXISTS mobile_banner_url text;

COMMENT ON COLUMN public.vendors.mobile_banner_url IS
  'Store banner for phones and the app, about 1080 x 720 px (3:2). NULL = use banner_url.';
