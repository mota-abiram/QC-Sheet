-- Positive leads per day, read from the client's fallback Google Sheet (the lead
-- quality the team records there). NULL = the sheet does not record it.
ALTER TABLE public.daily_performance
  ADD COLUMN IF NOT EXISTS positive_leads integer;
