-- Keep daily_performance current without anyone pressing "Sync now".
--
-- Before: the Google / Meta crons ran once a day (09:00 IST) and synced
-- yesterday only, so today's spend/leads, late-attributed conversions for
-- earlier days, and sheet-sourced clients only refreshed when someone opened
-- the dashboard.
--
-- After: every 3 hours each ad sync re-pulls the last 3 days through today
-- (IST) via the functions' new `lookbackDays` option, and a new job fans the
-- sheet sync out across every sheet-connected client.
--
-- The existing jobs' commands already carry the SYNC_SECRET header, so they
-- are edited in place (body swapped) and the sheet job is derived from the
-- Google one, rather than repeating the secret in another file.

SELECT cron.alter_job(
  jobid,
  schedule := '0 */3 * * *',
  command  := replace(command, '''{}''::jsonb', '''{"lookbackDays": 3}''::jsonb')
)
FROM cron.job WHERE jobname = 'daily-google-ads-sync';

SELECT cron.alter_job(
  jobid,
  schedule := '5 */3 * * *',
  command  := replace(command, '''{}''::jsonb', '''{"lookbackDays": 3}''::jsonb')
)
FROM cron.job WHERE jobname = 'daily-meta-ads-sync';

SELECT cron.unschedule('sheet-data-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sheet-data-sync');

SELECT cron.schedule(
  'sheet-data-sync',
  '10 */3 * * *',
  (SELECT replace(command, '/functions/v1/sync-google-ads', '/functions/v1/sync-sheet-data')
     FROM cron.job WHERE jobname = 'daily-google-ads-sync')
);
