-- ============================================================
-- The original GA4 cron (20260622120001_ga4_schedule_sync.sql) was never
-- actually applied to this database, and depended on Vault secrets that were
-- never created either — so daily GA4 sync only ever ran once, on the day it
-- was first connected (2026-06-21). This replaces it with a self-contained
-- job (no Vault dependency), mirroring how daily-google-ads-sync is wired up.
--
-- SYNC_SECRET was rotated as part of this fix (its prior value could not be
-- read back) and embedded directly below, matching the function secret set
-- via `supabase secrets set SYNC_SECRET=...`.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('daily-ga4-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-ga4-sync');

-- Run at 05:00 UTC daily (yesterday's GA4 metrics for every client with a
-- ga_property_id set).
SELECT cron.schedule(
  'daily-ga4-sync',
  '0 5 * * *',
  $job$
  SELECT net.http_post(
    url     := 'https://jppcjdpwcbveptusjhpl.supabase.co/functions/v1/daily-sync',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer d865dd6959a192ecd485063fc7dbe8d7fad646b0600ec83a807d6fec61a3f5ad'
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $job$
);
