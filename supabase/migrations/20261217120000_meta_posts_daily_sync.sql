-- Store a daily snapshot of how many posts each client published on their Facebook Page and
-- Instagram account, so the Marketing tab has history and still has a number when Meta can't be
-- reached. The `sync-meta-posts` edge function fills this table every day.

CREATE TABLE IF NOT EXISTS public.meta_post_counts (
  client_id       uuid        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  year            integer     NOT NULL,
  month           integer     NOT NULL CHECK (month BETWEEN 1 AND 12),
  facebook_count  integer,            -- null = no Facebook Page linked
  instagram_count integer,            -- null = no Instagram account linked
  total_count     integer     NOT NULL DEFAULT 0,
  synced_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, year, month)
);

ALTER TABLE public.meta_post_counts ENABLE ROW LEVEL SECURITY;

-- Readable by whoever can see the client (the clients table's own RLS applies inside the subquery).
-- No write policies: only the edge function (service role) writes.
DROP POLICY IF EXISTS "meta_post_counts_select" ON public.meta_post_counts;
CREATE POLICY "meta_post_counts_select" ON public.meta_post_counts
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clients c WHERE c.id = meta_post_counts.client_id));

COMMENT ON COLUMN public.sync_logs.platform IS 'ga4 | google_ads | meta_ads | meta_posts — null on rows written before this column existed (all GA4)';

-- Daily at 03:40 UTC (09:10 IST), after the Meta ads sync. The command is copied from the existing
-- Meta ads job with the function name and body swapped, so the SYNC_SECRET isn't repeated here.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('daily-meta-posts-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-meta-posts-sync');

DO $$
DECLARE base_cmd text;
BEGIN
  SELECT command INTO base_cmd FROM cron.job WHERE jobname = 'daily-meta-ads-sync';
  IF base_cmd IS NULL THEN
    RAISE EXCEPTION 'daily-meta-ads-sync job not found; cannot derive the meta-posts job from it';
  END IF;
  PERFORM cron.schedule(
    'daily-meta-posts-sync',
    '40 3 * * *',
    replace(replace(base_cmd, '/functions/v1/sync-meta-ads', '/functions/v1/sync-meta-posts'),
            '''{"lookbackDays": 3}''::jsonb', '''{}''::jsonb')
  );
END $$;
