-- Tracking history: each courier event shows its own (newest) scan, at its
-- real time. Data only, from the raw payload every event keeps; no schema
-- change.
--
-- Stage, 2026-12-03: a parcel delivered to the Ahmedabad warehouse showed
-- "DELIVERED - Deesa_NeminathNagar_D, Manifested - Out for Pickup".
-- courier-tracking-webhook stored scans[0], and Shiprocket sends the whole
-- scan history oldest first, so every event got the pickup scan.
-- It also read current_timestamp ("01 12 2026 16:42:11", Indian time) as
-- UTC, so event times were 5h30m late.
-- The webhook now stores the newest scan and reads the time as IST
-- (_shared/shiprocket.ts: latestShiprocketScan, parseShiprocketTimestamp).
-- This puts the events already stored right the same way.
--
-- Safe to run again: both values are worked out from raw_payload. Rows with
-- no scans, or no current_timestamp, are left alone. NDR decisions
-- (shiprocket-ndr-action) have neither.

-- 1. Activity and location from the newest scan: the latest date, and on a
--    tie or with no dates, the later one in the list (as the webhook does).
UPDATE public.shipment_events e
SET activity = nullif(latest.scan ->> 'activity', ''),
    location = nullif(latest.scan ->> 'location', '')
FROM (
  SELECT ev.id,
         (SELECT s.scan
          FROM jsonb_array_elements(ev.raw_payload -> 'scans') WITH ORDINALITY AS s(scan, n)
          WHERE jsonb_typeof(s.scan) = 'object'
          ORDER BY coalesce(s.scan ->> 'date', '') DESC, s.n DESC
          LIMIT 1) AS scan
  FROM public.shipment_events ev
  WHERE jsonb_typeof(ev.raw_payload -> 'scans') = 'array'
) latest
WHERE latest.id = e.id
  AND latest.scan IS NOT NULL
  AND (e.activity IS DISTINCT FROM nullif(latest.scan ->> 'activity', '')
       OR e.location IS DISTINCT FROM nullif(latest.scan ->> 'location', ''));

-- 2. Event time: Shiprocket's "DD MM YYYY HH:mm:ss" is Indian time.
UPDATE public.shipment_events
SET event_timestamp =
      (to_timestamp(raw_payload ->> 'current_timestamp', 'DD MM YYYY HH24:MI:SS')::timestamp)
        AT TIME ZONE 'Asia/Kolkata'
WHERE raw_payload ->> 'current_timestamp' ~ '^\d{2} \d{2} \d{4} \d{2}:\d{2}:\d{2}$'
  AND event_timestamp IS DISTINCT FROM
      (to_timestamp(raw_payload ->> 'current_timestamp', 'DD MM YYYY HH24:MI:SS')::timestamp)
        AT TIME ZONE 'Asia/Kolkata';
