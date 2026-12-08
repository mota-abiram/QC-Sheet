-- Google Business Profile in the monthly performance report.
--
-- * One agency-level Google login is authorised once (google-ads-oauth with
--   ?start=gbp); its refresh token lives in google_business_settings.
-- * Each client points at its own Business Profile location.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS gbp_account_id text,
  ADD COLUMN IF NOT EXISTS gbp_location_id text;

COMMENT ON COLUMN public.clients.gbp_account_id IS 'Google Business Profile account ID (numeric part of accounts/{id}).';
COMMENT ON COLUMN public.clients.gbp_location_id IS 'Google Business Profile location ID (numeric part of locations/{id}).';

-- Single-row settings table holding the Business Profile OAuth refresh token.
CREATE TABLE IF NOT EXISTS public.google_business_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  refresh_token text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.google_business_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Locked down: no policies, so only edge functions (service_role) can read it.
ALTER TABLE public.google_business_settings ENABLE ROW LEVEL SECURITY;
