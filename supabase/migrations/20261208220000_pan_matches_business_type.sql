-- A boutique's PAN must agree with its business type (statement check,
-- 8 Dec 2026). The 4th character of a PAN says who holds it - P individual,
-- F firm or LLP, C company, H HUF - and the business type decides
-- income-tax TDS (194-O): an individual or HUF is free of it up to Rs 5 lakh
-- of sales a year, a firm or company is not. Stage: AB0001 was registered as
-- "Private Limited" with an individual's PAN (ABCPE1234F), so TDS was taken
-- from its first order.
--
-- The seller form now refuses such a pair (src/lib/vendorKyc.ts,
-- panConstitutionProblem) and admin's KYC view warns about rows saved
-- before. Here the database refuses it too, on any new KYC row and whenever
-- the PAN or the business type changes (registration, admin_set_vendor_gstin).
-- Rows already saved are left as they are until one of those changes.

CREATE OR REPLACE FUNCTION public.pan_letter_for_constitution(_constitution text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _constitution
    WHEN 'proprietorship' THEN 'P'
    WHEN 'partnership' THEN 'F'
    WHEN 'llp' THEN 'F'
    WHEN 'private_limited' THEN 'C'
    WHEN 'huf' THEN 'H'
  END;
$$;

CREATE OR REPLACE FUNCTION public.check_kyc_pan_matches_constitution()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_letter text := upper(substr(btrim(coalesce(NEW.pan, '')), 4, 1));
  v_expected text := public.pan_letter_for_constitution(NEW.business_constitution);
BEGIN
  IF NEW.pan IS NULL OR NEW.business_constitution IS NULL OR v_expected IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND upper(btrim(NEW.pan)) IS NOT DISTINCT FROM upper(btrim(OLD.pan))
     AND NEW.business_constitution IS NOT DISTINCT FROM OLD.business_constitution THEN
    RETURN NEW;
  END IF;
  IF v_letter <> v_expected THEN
    RAISE EXCEPTION USING
      ERRCODE = 'check_violation',
      MESSAGE = format(
        'This PAN is %s (4th letter %s), but the business type is %s. Check the business type or the PAN - they must match.',
        CASE v_letter
          WHEN 'P' THEN 'an individual''s' WHEN 'F' THEN 'a firm''s or LLP''s' WHEN 'C' THEN 'a company''s'
          WHEN 'H' THEN 'an HUF''s' WHEN 'A' THEN 'an association of persons''' WHEN 'B' THEN 'a body of individuals'''
          WHEN 'T' THEN 'a trust''s' WHEN 'L' THEN 'a local authority''s' WHEN 'J' THEN 'an artificial juridical person''s'
          WHEN 'G' THEN 'a government body''s' ELSE 'of type ' || v_letter END,
        v_letter,
        CASE NEW.business_constitution
          WHEN 'proprietorship' THEN 'Proprietorship / Individual' WHEN 'partnership' THEN 'Partnership Firm'
          WHEN 'llp' THEN 'Limited Liability Partnership (LLP)' WHEN 'private_limited' THEN 'Private Limited Company / OPC'
          WHEN 'huf' THEN 'HUF (Hindu Undivided Family)' ELSE NEW.business_constitution END);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_kyc_pan_matches_constitution ON public.vendor_kyc;
CREATE TRIGGER check_kyc_pan_matches_constitution
  BEFORE INSERT OR UPDATE OF pan, business_constitution ON public.vendor_kyc
  FOR EACH ROW EXECUTE FUNCTION public.check_kyc_pan_matches_constitution();
