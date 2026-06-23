-- Add site visit fields to client_scopes table
ALTER TABLE public.client_scopes 
ADD COLUMN IF NOT EXISTS site_visit_target integer NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS cost_per_site_visit_target numeric NOT NULL DEFAULT 0;

-- Add new columns to weekly_meetings for the restructured data
ALTER TABLE public.weekly_meetings
ADD COLUMN IF NOT EXISTS leads_target numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS site_visit_target numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS cost_per_site_visit_target numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS leads_achieved integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS site_visits_actual integer DEFAULT 0,
ADD COLUMN IF NOT EXISTS cost_per_site_visit_actual numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS seo_overview numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS engagement_rate numeric DEFAULT 0,
ADD COLUMN IF NOT EXISTS cpm numeric DEFAULT 0;

-- Remove old columns that are being replaced (if they exist and aren't needed)
-- Keep existing columns for backwards compatibility but new structure takes priority