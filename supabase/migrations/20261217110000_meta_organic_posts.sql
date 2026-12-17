-- Link a client to the Facebook Page and Instagram account managed in Meta Business Suite,
-- so the Marketing tab can count posts published this month against the monthly target.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS facebook_page_id text,
  ADD COLUMN IF NOT EXISTS instagram_account_id text;

-- The activity type whose count is filled in automatically from those accounts.
INSERT INTO public.activity_types (name, display_name, description)
VALUES ('social_media_posts', 'Social Media Posts', 'Posts published on the client''s Facebook Page and Instagram account (counted automatically from Meta).')
ON CONFLICT (name) DO NOTHING;
