-- ============================================================
-- Switch the paid-ads data source from Google Sheets to the
-- Google Ads API. Adds per-client credential columns and a
-- sync_logs-friendly source marker. The old sheet columns are
-- left in place for one release so nothing breaks mid-migration;
-- a follow-up migration drops them once every client is connected.
-- ============================================================

-- Per-client Google Ads account. Auth is handled at the MCC level (see the
-- google_ads_mcc migration), so only the customer ID lives on the client.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS google_ads_customer_id text;

COMMENT ON COLUMN public.clients.google_ads_customer_id IS
  'Google Ads customer ID (digits only, no dashes) for this client''s ad account.';
