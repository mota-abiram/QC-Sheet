-- Client monthly report (Excel) support.
--
-- * Positive leads per channel, entered weekly (the client's feedback on
--   which leads were genuine). The report adds the month up per channel;
--   the weekly Lead quality % is derived from them.
-- * Location and configuration: shown in the report header.

ALTER TABLE public.weekly_meetings
  ADD COLUMN IF NOT EXISTS positive_leads_meta integer,
  ADD COLUMN IF NOT EXISTS positive_leads_google integer;

COMMENT ON COLUMN public.weekly_meetings.positive_leads_meta IS
  'Meta leads the client rated positive for this week (manual, from client feedback).';
COMMENT ON COLUMN public.weekly_meetings.positive_leads_google IS
  'Google leads the client rated positive for this week (manual, from client feedback).';

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS configuration text;

COMMENT ON COLUMN public.clients.location IS 'Project location, e.g. "Kompally, Hyderabad". Shown on the monthly report.';
COMMENT ON COLUMN public.clients.configuration IS 'Product configuration, e.g. "1, 2 & 3 BHK". Shown on the monthly report.';
