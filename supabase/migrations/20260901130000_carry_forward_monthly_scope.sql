-- ============================================================
-- Carry the previous month's budget forward into the current month
-- ============================================================
-- Budgets rarely change month to month, but until now every month started
-- with no client_scopes row at all: the dashboard showed "No budget
-- configured for this month" and someone had to retype the same numbers for
-- every client. Instead, each month now inherits the previous month's budget
-- and targets automatically. Performance marketers change it from
-- "Edit Monthly Budget" whenever the budget actually moves.
--
-- Only budget/target fields are carried. Month-specific figures that describe
-- what actually happened (rating, churning, value add, manual site visits,
-- Hotstar spend, positive %) deliberately start empty each month.
--
-- Carry-forward is strictly from the immediately preceding month, so a client
-- that has been paused for months doesn't suddenly get a live budget again.
-- ============================================================

CREATE OR REPLACE FUNCTION public.carry_forward_client_scopes(
  p_month     integer DEFAULT NULL,
  p_year      integer DEFAULT NULL,
  p_client_id uuid    DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- The team works in IST, so "current month" must roll over at IST midnight,
  -- not UTC midnight.
  v_now        timestamp := (now() AT TIME ZONE 'Asia/Kolkata');
  v_month      integer := COALESCE(p_month, EXTRACT(MONTH FROM v_now)::integer);
  v_year       integer := COALESCE(p_year,  EXTRACT(YEAR  FROM v_now)::integer);
  v_prev_month integer;
  v_prev_year  integer;
  v_days       integer;
  v_inserted   integer;
BEGIN
  IF v_month = 1 THEN
    v_prev_month := 12;
    v_prev_year  := v_year - 1;
  ELSE
    v_prev_month := v_month - 1;
    v_prev_year  := v_year;
  END IF;

  -- Month lengths differ, so the daily budget is re-derived for the target
  -- month rather than copied (same formula the Edit Monthly Budget dialog uses).
  v_days := EXTRACT(DAY FROM (make_date(v_year, v_month, 1) + INTERVAL '1 month - 1 day'))::integer;

  INSERT INTO public.client_scopes (
    client_id, month, year,
    total_scope, daily_budget,
    google_budget, google_budget_percentage, google_cpl, google_leads,
    meta_budget, meta_budget_percentage, meta_cpl, meta_leads,
    average_cpl, target,
    content_targets, site_visit_target, cost_per_site_visit_target
  )
  SELECT
    prev.client_id, v_month, v_year,
    prev.total_scope,
    CASE WHEN v_days > 0 THEN round(prev.total_scope / v_days) ELSE prev.daily_budget END,
    prev.google_budget, prev.google_budget_percentage, prev.google_cpl, prev.google_leads,
    prev.meta_budget, prev.meta_budget_percentage, prev.meta_cpl, prev.meta_leads,
    prev.average_cpl, prev.target,
    COALESCE(prev.content_targets, '{}'::jsonb),
    COALESCE(prev.site_visit_target, 0),
    COALESCE(prev.cost_per_site_visit_target, 0)
  FROM public.client_scopes prev
  WHERE prev.month = v_prev_month
    AND prev.year  = v_prev_year
    AND (p_client_id IS NULL OR prev.client_id = p_client_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.client_scopes cur
      WHERE cur.client_id = prev.client_id
        AND cur.month = v_month
        AND cur.year  = v_year
    )
  ON CONFLICT (client_id, month, year) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

COMMENT ON FUNCTION public.carry_forward_client_scopes(integer, integer, uuid) IS
  'Copies the previous month''s budget/targets into the given month (default: current IST month) for every client that has no row for that month yet. Idempotent; never overwrites an existing row.';

-- SECURITY DEFINER because the dashboard calls this on demand (see
-- useMonthlyData) for users whose RLS lets them read a client but not insert
-- scopes. It only ever copies values that already exist for the previous
-- month, so it can't be used to write arbitrary data.
REVOKE ALL ON FUNCTION public.carry_forward_client_scopes(integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.carry_forward_client_scopes(integer, integer, uuid) TO authenticated, service_role;

-- Runs daily rather than only on the 1st: a missed run (or a client whose
-- previous month was filled in late) is picked up the next day, and the
-- NOT EXISTS guard makes repeat runs no-ops.
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule('carry-forward-client-scopes')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'carry-forward-client-scopes');

SELECT cron.schedule(
  'carry-forward-client-scopes',
  '0 19 * * *',  -- 19:00 UTC = 00:30 IST, just after the IST month rolls over
  $job$ SELECT public.carry_forward_client_scopes(); $job$
);

-- Backfill the month this migration lands in.
SELECT public.carry_forward_client_scopes();
