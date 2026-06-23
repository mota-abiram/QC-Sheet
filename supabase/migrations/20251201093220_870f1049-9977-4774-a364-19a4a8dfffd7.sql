-- Create storage bucket for monthly PDF reports
INSERT INTO storage.buckets (id, name, public)
VALUES ('monthly-reports', 'monthly-reports', true)
ON CONFLICT (id) DO NOTHING;

-- Create table to track monthly snapshots
CREATE TABLE IF NOT EXISTS public.monthly_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  pdf_url TEXT NOT NULL,
  snapshot_data JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(client_id, month, year)
);

-- Enable RLS
ALTER TABLE public.monthly_snapshots ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Allow public read access to monthly_snapshots"
  ON public.monthly_snapshots FOR SELECT
  USING (true);

CREATE POLICY "Allow public insert access to monthly_snapshots"
  ON public.monthly_snapshots FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Allow public update access to monthly_snapshots"
  ON public.monthly_snapshots FOR UPDATE
  USING (true);

-- Storage policies for monthly-reports bucket
CREATE POLICY "Public read access to monthly reports"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'monthly-reports');

CREATE POLICY "Authenticated users can upload reports"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'monthly-reports');

CREATE POLICY "Authenticated users can update reports"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'monthly-reports');