-- ============================================================
-- GA4 / SEO merge — schedule the daily sync (pg_cron + pg_net)
-- ============================================================
-- Fires daily and POSTs to the `daily-sync` Edge Function, which fetches
-- yesterday's GA4 metrics for every client that has a ga_property_id set.
--
-- The function base URL and the SYNC_SECRET are read from Supabase Vault at
-- runtime, so no secret is stored in this file. Create them ONCE before the
-- first run (values are encrypted at rest):
--
--   select vault.create_secret('https://<REF>.supabase.co/functions/v1', 'ga4_functions_url');
--   select vault.create_secret('<SYNC_SECRET>',                          'ga4_sync_secret');
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Re-runnable: drop any prior definition first.
SELECT cron.unschedule('daily-ga4-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-ga4-sync');

-- Run at 05:00 UTC daily.
SELECT cron.schedule(
  'daily-ga4-sync',
  '0 5 * * *',
  $job$
  SELECT net.http_post(
    url     := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ga4_functions_url') || '/daily-sync',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ga4_sync_secret')
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $job$
);

-- Inspect / manage:
--   select * from cron.job;
--   select * from cron.job_run_details order by start_time desc limit 20;
--   select cron.unschedule('daily-ga4-sync');
