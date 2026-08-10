-- ============================================================
-- Schedule the daily Meta Ads sync (pg_cron + pg_net)
-- ============================================================
-- Without this, meta_spend/meta_leads only refreshed when someone opened a
-- client's dashboard (the on-page-load sync in Dashboard.tsx), so clients
-- whose dashboards weren't opened regularly went stale while Google Ads kept
-- updating via its own cron. This mirrors daily-google-ads-sync exactly.
--
-- Runs at 03:35 UTC daily (just after the Google Ads sync) and POSTs to the
-- `sync-meta-ads` Edge Function with an empty body, which syncs yesterday's
-- spend/leads for every client that has a meta_ad_account_id set.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('daily-meta-ads-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-meta-ads-sync');

SELECT cron.schedule(
  'daily-meta-ads-sync',
  '35 3 * * *',
  $job$
  SELECT net.http_post(
    url     := 'https://jppcjdpwcbveptusjhpl.supabase.co/functions/v1/sync-meta-ads',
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
