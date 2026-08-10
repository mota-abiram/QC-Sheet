-- ============================================================
-- Support multiple Google Ads MCCs and multiple Meta Business Portfolios.
-- ============================================================
-- Google: an ad account can live under any one of several manager (MCC)
-- accounts. We record which MCC owns the selected account so syncs send the
-- correct login-customer-id header.
--
-- Meta: an ad account can live under any one of several Business Portfolios,
-- each with its own system-user access token. We record which configured
-- token (by index into the META_ACCESS_TOKEN secret list) owns the account.
-- ============================================================

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS google_ads_login_customer_id text,
  ADD COLUMN IF NOT EXISTS meta_token_index smallint;

COMMENT ON COLUMN public.clients.google_ads_login_customer_id IS
  'Which configured Google Ads MCC (manager account) owns this client''s ad account.';
COMMENT ON COLUMN public.clients.meta_token_index IS
  'Index into the META_ACCESS_TOKEN secret list identifying which Business Portfolio token owns this client''s ad account.';
