-- Positive leads per day and channel, from the Quality ratings in the client's lead
-- sheet (sync-lead-quality). NULL = no lead that day has been rated yet.
ALTER TABLE public.daily_performance
  ADD COLUMN IF NOT EXISTS google_positive_leads integer,
  ADD COLUMN IF NOT EXISTS meta_positive_leads integer;
