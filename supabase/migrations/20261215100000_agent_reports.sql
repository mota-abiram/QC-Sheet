-- Reporting agent output.
--
-- The report-agent Edge Function writes one row per client per month per day it
-- runs: the computed analysis (pacing, flags), the commentary, and the overall
-- health. Writes come only from the function (service role); people can read the
-- reports of clients they have access to.

CREATE TABLE IF NOT EXISTS public.agent_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month       integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  year        integer NOT NULL,
  run_date    date NOT NULL,
  health      text NOT NULL CHECK (health IN ('critical', 'warning', 'ok')),
  analysis    jsonb NOT NULL,
  summary     text NOT NULL DEFAULT '',
  actions     jsonb NOT NULL DEFAULT '[]'::jsonb,
  source      text NOT NULL DEFAULT 'template' CHECK (source IN ('claude', 'template')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, month, year, run_date)
);

CREATE INDEX IF NOT EXISTS agent_reports_client_recent_idx
  ON public.agent_reports (client_id, run_date DESC);

ALTER TABLE public.agent_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read reports for clients they can access"
  ON public.agent_reports FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

-- Weekly run, Monday 09:00 IST (03:30 UTC), for every performance client.
-- Derived from the Google sync job so the SYNC_SECRET header is not repeated in
-- this file. Skipped quietly if that job is missing.
DO $$
DECLARE
  base_command text;
BEGIN
  SELECT command INTO base_command FROM cron.job WHERE jobname = 'daily-google-ads-sync';
  IF base_command IS NULL THEN
    RAISE NOTICE 'daily-google-ads-sync not found; weekly-report-agent not scheduled';
    RETURN;
  END IF;

  PERFORM cron.unschedule('weekly-report-agent')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-report-agent');

  PERFORM cron.schedule(
    'weekly-report-agent',
    '30 3 * * 1',
    replace(
      replace(base_command, '/functions/v1/sync-google-ads', '/functions/v1/report-agent'),
      '''{"lookbackDays": 3}''::jsonb', '''{}''::jsonb'
    )
  );
END $$;
