
-- Add logo_url column to clients table for optional client logo
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS logo_url text;

-- Create storage bucket for client logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('client-logos', 'client-logos', true)
ON CONFLICT (id) DO NOTHING;

-- RLS policies for client logos bucket
CREATE POLICY "Client logos are publicly accessible"
ON storage.objects FOR SELECT
USING (bucket_id = 'client-logos');

CREATE POLICY "Admins can upload client logos"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'client-logos' AND is_admin(auth.uid()::uuid));

CREATE POLICY "Admins can update client logos"
ON storage.objects FOR UPDATE
USING (bucket_id = 'client-logos' AND is_admin(auth.uid()::uuid));

CREATE POLICY "Admins can delete client logos"
ON storage.objects FOR DELETE
USING (bucket_id = 'client-logos' AND is_admin(auth.uid()::uuid));
