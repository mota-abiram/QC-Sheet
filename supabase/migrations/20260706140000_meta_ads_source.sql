-- ============================================================
-- Meta (Facebook/Instagram) Ads ingestion — mirrors the Google Ads setup.
-- ============================================================
-- Auth is a single Business-Manager system-user access token (reaches every ad
-- account the business manages), stored centrally. Each client maps to its own
-- ad account id.
-- ============================================================

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS meta_ad_account_id text;

COMMENT ON COLUMN public.clients.meta_ad_account_id IS
  'Meta ad account id (digits only, no act_ prefix) for this client.';

-- Single-row settings table holding the system-user access token.
CREATE TABLE IF NOT EXISTS public.meta_ads_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  access_token text,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.meta_ads_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Locked down: edge functions (service_role) read it; never exposed to browser.
ALTER TABLE public.meta_ads_settings ENABLE ROW LEVEL SECURITY;
