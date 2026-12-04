-- Every table on screen shows "Created" and "Last updated" (user, 4 Dec
-- 2026). These tables are shown in one but had no created_at and/or
-- updated_at. Add them, fill old rows from the best date they already have
-- (a document is created when it is issued; never touched since = updated
-- when created), and keep updated_at current on every change.

-- created_at for documents that only had issued_at
ALTER TABLE public.credit_notes ADD COLUMN IF NOT EXISTS created_at timestamptz;
ALTER TABLE public.fee_invoices ADD COLUMN IF NOT EXISTS created_at timestamptz;
ALTER TABLE public.platform_invoices ADD COLUMN IF NOT EXISTS created_at timestamptz;
UPDATE public.credit_notes SET created_at = coalesce(issued_at, now()) WHERE created_at IS NULL;
UPDATE public.fee_invoices SET created_at = coalesce(issued_at, now()) WHERE created_at IS NULL;
UPDATE public.platform_invoices SET created_at = coalesce(issued_at, now()) WHERE created_at IS NULL;
ALTER TABLE public.credit_notes ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.fee_invoices ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;
ALTER TABLE public.platform_invoices ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;

-- updated_at, filled with created_at, then stamped on every update
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['invoices', 'credit_notes', 'fee_invoices', 'platform_invoices',
                           'settlements', 'order_cancellations', 'stock_movements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_at timestamptz', t);
    EXECUTE format('UPDATE public.%I SET updated_at = coalesce(created_at, now()) WHERE updated_at IS NULL', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'update_' || t || '_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()',
                   'update_' || t || '_updated_at', t);
  END LOOP;
END $$;
