-- ============================================================
-- Site visits have no API source (unlike ad spend/leads), so let the team
-- enter the month's total directly on the scope instead of only deriving it
-- from summed weekly-meeting entries.
-- ============================================================

ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS manual_site_visits integer;

COMMENT ON COLUMN public.client_scopes.manual_site_visits IS
  'Manually entered total site visits for the month. Takes priority over the sum of weekly_meetings.site_visits_actual when set.';
