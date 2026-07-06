-- ============================================================
-- Switch Google Ads auth to a single MCC (manager account) token.
-- ============================================================
-- Instead of a refresh token per client, we authorize the MCC once and store
-- one refresh token centrally. Each client still maps to its own child
-- customer ID (that stays on clients.google_ads_customer_id).
-- ============================================================

-- No longer need a token per client.
ALTER TABLE public.clients
  DROP COLUMN IF EXISTS google_ads_refresh_token;

-- Single-row settings table holding the MCC-level OAuth refresh token.
CREATE TABLE IF NOT EXISTS public.google_ads_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  refresh_token text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed the single row so callers can always UPDATE it.
INSERT INTO public.google_ads_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Lock it down: no direct client access. Edge functions use the service_role
-- key, which bypasses RLS, so the token is never exposed to the browser.
ALTER TABLE public.google_ads_settings ENABLE ROW LEVEL SECURITY;
