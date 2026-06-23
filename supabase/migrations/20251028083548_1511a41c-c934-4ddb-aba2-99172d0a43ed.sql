-- Add enabled_activities column to clients table
ALTER TABLE public.clients
ADD COLUMN enabled_activities jsonb DEFAULT '{"fbInsta": true, "linkedinBlogs": true, "whatsappBlast": true, "emailMarketing": true, "website": true, "youtube": true, "adroll": true}'::jsonb;

-- Add content_scope to client_scopes table
ALTER TABLE public.client_scopes
ADD COLUMN content_scope integer NOT NULL DEFAULT 0;

-- Change client_meetings to client_rating in client_scopes table
ALTER TABLE public.client_scopes
RENAME COLUMN client_meetings TO client_rating;

ALTER TABLE public.client_scopes
ALTER COLUMN client_rating TYPE numeric USING client_rating::numeric;

ALTER TABLE public.client_scopes
ALTER COLUMN client_rating SET DEFAULT 0;

-- Update marketing_activities table to store counts instead of booleans
-- Drop defaults first
ALTER TABLE public.marketing_activities
ALTER COLUMN fb_insta DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN linkedin_blogs DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN whatsapp_blast DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN email_marketing DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN website DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN youtube DROP DEFAULT;

ALTER TABLE public.marketing_activities
ALTER COLUMN adroll DROP DEFAULT;

-- Change column types
ALTER TABLE public.marketing_activities
ALTER COLUMN fb_insta TYPE integer USING CASE WHEN fb_insta THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN linkedin_blogs TYPE integer USING CASE WHEN linkedin_blogs THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN whatsapp_blast TYPE integer USING CASE WHEN whatsapp_blast THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN email_marketing TYPE integer USING CASE WHEN email_marketing THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN website TYPE integer USING CASE WHEN website THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN youtube TYPE integer USING CASE WHEN youtube THEN 1 ELSE 0 END;

ALTER TABLE public.marketing_activities
ALTER COLUMN adroll TYPE integer USING CASE WHEN adroll THEN 1 ELSE 0 END;

-- Add new defaults
ALTER TABLE public.marketing_activities
ALTER COLUMN fb_insta SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN linkedin_blogs SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN whatsapp_blast SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN email_marketing SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN website SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN youtube SET DEFAULT 0;

ALTER TABLE public.marketing_activities
ALTER COLUMN adroll SET DEFAULT 0;