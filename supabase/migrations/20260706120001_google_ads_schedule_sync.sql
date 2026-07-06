-- ============================================================
-- Schedule the daily Google Ads sync (pg_cron + pg_net)
-- ============================================================
-- Fires every day at 03:30 UTC (= 09:00 IST) and POSTs to the
-- `sync-google-ads` Edge Function with an empty body, which syncs yesterday's
-- spend/leads for every client that has a google_ads_customer_id set.
--
-- The function is deployed with verify_jwt=false, so it needs no privileged
-- secret. We still send the project's anon key as the apikey/Authorization so
-- the Edge gateway accepts the request. The anon key is public (it ships in the
-- frontend bundle), so embedding it here is fine.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Re-runnable: drop any prior definition first.
SELECT cron.unschedule('daily-google-ads-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-google-ads-sync');

SELECT cron.schedule(
  'daily-google-ads-sync',
  '30 3 * * *',
  $job$
  SELECT net.http_post(
    url     := 'https://jppcjdpwcbveptusjhpl.supabase.co/functions/v1/sync-google-ads',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwcGNqZHB3Y2J2ZXB0dXNqaHBsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE1MDIxNDUsImV4cCI6MjA3NzA3ODE0NX0.oR8UkaVUjiVJ2910Fmon4y_pRr3JTNJfJVSMrvL-m74',
                 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwcGNqZHB3Y2J2ZXB0dXNqaHBsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE1MDIxNDUsImV4cCI6MjA3NzA3ODE0NX0.oR8UkaVUjiVJ2910Fmon4y_pRr3JTNJfJVSMrvL-m74'
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $job$
);

-- Inspect / manage:
--   select * from cron.job;
--   select * from cron.job_run_details order by start_time desc limit 20;
--   select cron.unschedule('daily-google-ads-sync');
