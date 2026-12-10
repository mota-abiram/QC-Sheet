-- Positive % gets a monthly target like the other scorecard metrics.
--
-- positive_percentage (the month's actual, entered by hand) already exists;
-- this adds the target it is judged against, and carries the target into
-- each new month alongside the other budget/targets. The actual still starts
-- empty every month.

ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS positive_percentage_target numeric;

COMMENT ON COLUMN public.client_scopes.positive_percentage_target IS
  'Target share (0-100) of leads the client rates as positive/qualified for the month. Compared with positive_percentage on the QC scorecard.';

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
    content_targets, site_visit_target, cost_per_site_visit_target,
    positive_percentage_target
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
    COALESCE(prev.cost_per_site_visit_target, 0),
    prev.positive_percentage_target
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
