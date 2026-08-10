-- ============================================================
-- Hotstar (JioStar Ads Manager) has no public API — only a login-gated
-- dashboard with CSV/Excel export. So spend is tracked as a manually entered
-- monthly figure, same pattern as client_scopes.manual_site_visits, and kept
-- deliberately separate from Google/Meta budget math (not rolled into
-- amountSpent / totalScope / budget pacing).
-- ============================================================

ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS hotstar_spend numeric;

COMMENT ON COLUMN public.client_scopes.hotstar_spend IS
  'Manually entered Hotstar ad spend for the month (no public API exists to sync this automatically). Shown as its own card, not blended into Google/Meta budget totals.';
