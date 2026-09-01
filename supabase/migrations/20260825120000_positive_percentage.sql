-- ============================================================
-- "Positive %" replaces the derived CPL Over/Under card on the dashboard.
-- It's a qualitative lead-quality figure that comes from the client's own
-- CRM/sales feedback (share of leads judged genuine/positive), so there's
-- nothing to derive it from here — same manual-entry pattern as
-- client_scopes.manual_site_visits.
-- ============================================================

ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS positive_percentage numeric;

COMMENT ON COLUMN public.client_scopes.positive_percentage IS
  'Manually entered positive/qualified lead percentage for the month (0-100). No API source — entered by the team from client feedback.';
