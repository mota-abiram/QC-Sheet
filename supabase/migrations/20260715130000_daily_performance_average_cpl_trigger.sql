-- ============================================================
-- sync-google-ads and sync-meta-ads each read daily_performance, then
-- separately insert/update it — a real gap between read and write. A
-- genuine same-day collision (e.g. the 03:30 Google cron overlapping a
-- user-triggered Meta sync) means the loser's read is already stale by the
-- time it writes, so its average_cpl computation (which depends on the
-- OTHER platform's spend/leads) can be wrong, and the write itself is
-- counted as a writeError with no retry.
--
-- Fix: average_cpl is now computed by a trigger from the row's own final
-- google_*/meta_* values at write time, not by the application reading a
-- possibly-stale snapshot beforehand. Combined with switching both sync
-- functions to a single upsert per row (see their code), this makes each
-- platform's write fully atomic and eliminates the read/write gap — the
-- trigger sees whatever the other platform's most recent committed write
-- was, guaranteed by Postgres's own row-level locking during the upsert.
-- ============================================================

CREATE OR REPLACE FUNCTION public.compute_daily_performance_average_cpl()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  total_leads integer;
  total_spend numeric;
BEGIN
  total_leads := COALESCE(NEW.google_leads, 0) + COALESCE(NEW.meta_leads, 0);
  total_spend := COALESCE(NEW.google_spend, 0) + COALESCE(NEW.meta_spend, 0);
  NEW.average_cpl := CASE WHEN total_leads > 0 THEN total_spend / total_leads ELSE 0 END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_compute_daily_performance_average_cpl ON public.daily_performance;
CREATE TRIGGER trg_compute_daily_performance_average_cpl
  BEFORE INSERT OR UPDATE ON public.daily_performance
  FOR EACH ROW EXECUTE FUNCTION public.compute_daily_performance_average_cpl();
