-- Create clients table
CREATE TABLE public.clients (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  poc TEXT NOT NULL,
  google_sheets_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

-- Create policies for clients (public access for now, can be restricted later)
CREATE POLICY "Allow public read access to clients" 
ON public.clients FOR SELECT 
USING (true);

CREATE POLICY "Allow public insert access to clients" 
ON public.clients FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow public update access to clients" 
ON public.clients FOR UPDATE 
USING (true);

CREATE POLICY "Allow public delete access to clients" 
ON public.clients FOR DELETE 
USING (true);

-- Create client_scopes table (monthly budgets and targets)
CREATE TABLE public.client_scopes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  year INTEGER NOT NULL,
  total_scope NUMERIC NOT NULL DEFAULT 0,
  daily_budget NUMERIC NOT NULL DEFAULT 0,
  google_budget NUMERIC NOT NULL DEFAULT 0,
  google_budget_percentage NUMERIC NOT NULL DEFAULT 0,
  google_leads INTEGER NOT NULL DEFAULT 0,
  google_cpl NUMERIC NOT NULL DEFAULT 0,
  meta_budget NUMERIC NOT NULL DEFAULT 0,
  meta_budget_percentage NUMERIC NOT NULL DEFAULT 0,
  meta_leads INTEGER NOT NULL DEFAULT 0,
  meta_cpl NUMERIC NOT NULL DEFAULT 0,
  average_cpl NUMERIC NOT NULL DEFAULT 0,
  target INTEGER NOT NULL DEFAULT 0,
  client_churning NUMERIC NOT NULL DEFAULT 0,
  value_add NUMERIC NOT NULL DEFAULT 0,
  client_meetings INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(client_id, month, year)
);

-- Enable RLS
ALTER TABLE public.client_scopes ENABLE ROW LEVEL SECURITY;

-- Create policies for client_scopes
CREATE POLICY "Allow public read access to client_scopes" 
ON public.client_scopes FOR SELECT 
USING (true);

CREATE POLICY "Allow public insert access to client_scopes" 
ON public.client_scopes FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow public update access to client_scopes" 
ON public.client_scopes FOR UPDATE 
USING (true);

CREATE POLICY "Allow public delete access to client_scopes" 
ON public.client_scopes FOR DELETE 
USING (true);

-- Create daily_performance table
CREATE TABLE public.daily_performance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  google_spend NUMERIC NOT NULL DEFAULT 0,
  google_leads INTEGER NOT NULL DEFAULT 0,
  google_cpl NUMERIC NOT NULL DEFAULT 0,
  meta_spend NUMERIC NOT NULL DEFAULT 0,
  meta_leads INTEGER NOT NULL DEFAULT 0,
  meta_cpl NUMERIC NOT NULL DEFAULT 0,
  average_cpl NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(client_id, date)
);

-- Enable RLS
ALTER TABLE public.daily_performance ENABLE ROW LEVEL SECURITY;

-- Create policies for daily_performance
CREATE POLICY "Allow public read access to daily_performance" 
ON public.daily_performance FOR SELECT 
USING (true);

CREATE POLICY "Allow public insert access to daily_performance" 
ON public.daily_performance FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow public update access to daily_performance" 
ON public.daily_performance FOR UPDATE 
USING (true);

CREATE POLICY "Allow public delete access to daily_performance" 
ON public.daily_performance FOR DELETE 
USING (true);

-- Create marketing_activities table
CREATE TABLE public.marketing_activities (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  fb_insta BOOLEAN NOT NULL DEFAULT false,
  linkedin_blogs BOOLEAN NOT NULL DEFAULT false,
  whatsapp_blast BOOLEAN NOT NULL DEFAULT false,
  email_marketing BOOLEAN NOT NULL DEFAULT false,
  website BOOLEAN NOT NULL DEFAULT false,
  youtube BOOLEAN NOT NULL DEFAULT false,
  adroll BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(client_id, date)
);

-- Enable RLS
ALTER TABLE public.marketing_activities ENABLE ROW LEVEL SECURITY;

-- Create policies for marketing_activities
CREATE POLICY "Allow public read access to marketing_activities" 
ON public.marketing_activities FOR SELECT 
USING (true);

CREATE POLICY "Allow public insert access to marketing_activities" 
ON public.marketing_activities FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow public update access to marketing_activities" 
ON public.marketing_activities FOR UPDATE 
USING (true);

CREATE POLICY "Allow public delete access to marketing_activities" 
ON public.marketing_activities FOR DELETE 
USING (true);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_clients_updated_at
BEFORE UPDATE ON public.clients
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_client_scopes_updated_at
BEFORE UPDATE ON public.client_scopes
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_daily_performance_updated_at
BEFORE UPDATE ON public.daily_performance
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_marketing_activities_updated_at
BEFORE UPDATE ON public.marketing_activities
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create indexes for better query performance
CREATE INDEX idx_client_scopes_client_month ON public.client_scopes(client_id, year, month);
CREATE INDEX idx_daily_performance_client_date ON public.daily_performance(client_id, date);
CREATE INDEX idx_daily_performance_client_month ON public.daily_performance(client_id, year, month);
CREATE INDEX idx_marketing_activities_client_date ON public.marketing_activities(client_id, date);