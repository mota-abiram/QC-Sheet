-- Add default_content_targets column to clients table
ALTER TABLE public.clients 
ADD COLUMN default_content_targets jsonb DEFAULT '{}'::jsonb;