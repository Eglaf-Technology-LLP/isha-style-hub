-- Scheduled jobs (pg_cron) run as the database owner with no API token, so
-- is_privileged_writer() said "no" and protect_vendor_order_payout_fields()
-- silently undid their writes:
--   * generate-fee-invoices issued the fee invoice but its
--     vendor_orders.fee_invoice_id link was reverted, so the next morning
--     the same order was invoiced again (stage: one cancelled order got
--     ABF/2627/00001, 00002 and 00003 - Rs 500 + Rs 90 GST each time).
--   * process-vendor-payout-queue's due_notified_at was reverted, so the
--     "Payout ready - in queue" notice/email would repeat every day.
-- A direct database session (cron, migrations, SQL editor) is trusted. It is
-- recognised by having no API role at all AND not coming through the API
-- (PostgREST always connects as "authenticator" and always sets a role:
-- anon, authenticated or service_role) - so browser requests, signed in or
-- not, are still never trusted.
CREATE OR REPLACE FUNCTION public.is_privileged_writer()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(auth.role() = 'service_role', false)
      OR public.has_role(auth.uid(), 'admin')
      OR (auth.role() IS NULL AND session_user <> 'authenticator');
$$;
