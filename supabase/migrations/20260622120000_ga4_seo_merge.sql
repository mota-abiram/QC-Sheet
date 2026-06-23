-- ============================================================
-- GA4 / SEO merge — schema + RLS
-- ============================================================
-- Brings the standalone "GA4 Multi-Client Dashboard" into trackr.
--
-- Key adaptation: the SEO app keyed metrics off its own integer `clients`
-- table. Here metrics attach to trackr's existing UUID `clients` table, so the
-- GA4 tab inherits trackr's per-client access model (has_client_access).
--
-- Metrics are written ONLY by the daily-sync / ga4-backfill Edge Functions,
-- which run with the service_role key and bypass RLS. Authenticated users get
-- read-only access, scoped exactly like daily_performance.
-- ============================================================

-- ------------------------------------------------------------
-- 1. GA4 columns on clients (idempotent: the column may already exist)
-- ------------------------------------------------------------
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS ga_property_id VARCHAR(50);   -- numeric GA4 Property ID, e.g. "123456789"

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS ga_timezone VARCHAR(50) DEFAULT 'UTC';

-- One trackr client maps to at most one GA4 property.
CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_ga_property_id
  ON public.clients (ga_property_id)
  WHERE ga_property_id IS NOT NULL;

COMMENT ON COLUMN public.clients.ga_property_id IS 'Numeric GA4 Property ID synced into daily_metrics';

-- ------------------------------------------------------------
-- 2. daily_metrics : one row per client per day (synced from GA4)
-- ------------------------------------------------------------
-- A prior import of the standalone SEO app may have left a daily_metrics /
-- sync_logs table with an INTEGER client_id that cannot reference trackr's
-- UUID clients. Drop those incompatible versions so we can recreate correctly.
DROP TABLE IF EXISTS public.daily_metrics CASCADE;
DROP TABLE IF EXISTS public.sync_logs CASCADE;

CREATE TABLE public.daily_metrics (
  id                    UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id             UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date                  DATE NOT NULL,

  -- core GA4 metrics
  sessions              INTEGER DEFAULT 0,
  users                 INTEGER DEFAULT 0,
  new_users             INTEGER DEFAULT 0,
  pageviews             INTEGER DEFAULT 0,
  avg_session_duration  NUMERIC(10,2) DEFAULT 0,   -- seconds
  bounce_rate           NUMERIC(5,2) DEFAULT 0,    -- percentage 0-100

  -- organic-specific (sessionDefaultChannelGroup = "Organic Search")
  organic_sessions      INTEGER DEFAULT 0,

  synced_at             TIMESTAMPTZ DEFAULT now(),
  created_at            TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT unique_client_date UNIQUE (client_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_metrics_client_date
  ON public.daily_metrics (client_id, date DESC);

COMMENT ON TABLE public.daily_metrics IS 'GA4 daily metrics per client; written by the daily-sync Edge Function';

-- ------------------------------------------------------------
-- 3. sync_logs : audit trail for the sync / backfill functions
-- ------------------------------------------------------------
CREATE TABLE public.sync_logs (
  id                 UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id          UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  sync_date          DATE NOT NULL,
  status             VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failed', 'partial')),
  records_synced     INTEGER DEFAULT 0,
  error_message      TEXT,
  execution_time_ms  INTEGER,
  created_at         TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_created_at ON public.sync_logs (created_at DESC);

-- ------------------------------------------------------------
-- 4. Row Level Security
-- ------------------------------------------------------------
ALTER TABLE public.daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs     ENABLE ROW LEVEL SECURITY;

-- daily_metrics: readable by anyone who can access the client (same as
-- daily_performance). The sync Edge Functions use the service_role key and
-- bypass RLS; the write policies below additionally allow admins / team to
-- enter or correct metrics manually from the SEO tab.
DROP POLICY IF EXISTS "Users can view metrics for accessible clients" ON public.daily_metrics;
CREATE POLICY "Users can view metrics for accessible clients"
  ON public.daily_metrics FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

DROP POLICY IF EXISTS "Team can insert metrics for accessible clients" ON public.daily_metrics;
CREATE POLICY "Team can insert metrics for accessible clients"
  ON public.daily_metrics FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id) AND (
      public.is_admin(auth.uid()) OR
      public.has_role(auth.uid(), 'performance_team'::app_role) OR
      public.has_role(auth.uid(), 'team_lead'::app_role) OR
      public.is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Team can update metrics for accessible clients" ON public.daily_metrics;
CREATE POLICY "Team can update metrics for accessible clients"
  ON public.daily_metrics FOR UPDATE
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND (
      public.is_admin(auth.uid()) OR
      public.has_role(auth.uid(), 'performance_team'::app_role) OR
      public.has_role(auth.uid(), 'team_lead'::app_role) OR
      public.is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Team can delete metrics for accessible clients" ON public.daily_metrics;
CREATE POLICY "Team can delete metrics for accessible clients"
  ON public.daily_metrics FOR DELETE
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND (
      public.is_admin(auth.uid()) OR
      public.has_role(auth.uid(), 'team_lead'::app_role) OR
      public.is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- sync_logs: operational data, admins only.
DROP POLICY IF EXISTS "Admins can view sync logs" ON public.sync_logs;
CREATE POLICY "Admins can view sync logs"
  ON public.sync_logs FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));
