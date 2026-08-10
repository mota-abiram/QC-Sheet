-- ============================================================
-- Two fixes found in the 2026-07-15 audit:
--
-- 1. sync-google-ads / sync-meta-ads had no persistent error log (unlike
--    GA4's daily-sync, which writes to sync_logs). Their only trace was the
--    triggering cron's net._http_response row, which is pruned within ~24h —
--    exactly why the fractional-conversions write-bug went undetected for a
--    while. They now write to sync_logs too; add a `platform` column so rows
--    from all three sources can be told apart in the same table.
--
-- 2. Those same functions (plus list-google-ads-accounts/list-meta-ads-accounts)
--    had no real auth check — cron sent the *public* anon key as the bearer
--    token, which is not a secret, so anyone holding it could invoke them
--    directly. The functions now require either the SYNC_SECRET (cron) or a
--    real logged-in user session (browser) — see _shared/sync-auth.ts. This
--    migration re-points the two ad-platform crons at the actual SYNC_SECRET,
--    mirroring how the GA4 cron already authenticates
--    (20260708110000_ga4_schedule_sync_fix.sql).
-- ============================================================

ALTER TABLE public.sync_logs ADD COLUMN IF NOT EXISTS platform text;
COMMENT ON COLUMN public.sync_logs.platform IS 'ga4 | google_ads | meta_ads — null on rows written before this column existed (all GA4)';

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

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
                 'Authorization', 'Bearer d865dd6959a192ecd485063fc7dbe8d7fad646b0600ec83a807d6fec61a3f5ad'
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $job$
);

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
                 'Authorization', 'Bearer d865dd6959a192ecd485063fc7dbe8d7fad646b0600ec83a807d6fec61a3f5ad'
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $job$
);
