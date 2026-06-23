-- Create activity_types table to store all possible marketing activities
CREATE TABLE public.activity_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create client_activity_types to link clients with their enabled activities
CREATE TABLE public.client_activity_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  activity_type_id UUID NOT NULL REFERENCES public.activity_types(id) ON DELETE CASCADE,
  target_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(client_id, activity_type_id)
);

-- Create marketing_activity_entries to store actual values per date
CREATE TABLE public.marketing_activity_entries (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  activity_type_id UUID NOT NULL REFERENCES public.activity_types(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(client_id, activity_type_id, date)
);

-- Enable RLS on all new tables
ALTER TABLE public.activity_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_activity_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_activity_entries ENABLE ROW LEVEL SECURITY;

-- RLS for activity_types (everyone can view, only admins can manage)
CREATE POLICY "Anyone can view activity types"
ON public.activity_types FOR SELECT
USING (true);

CREATE POLICY "Only admins can create activity types"
ON public.activity_types FOR INSERT
WITH CHECK (is_admin(auth.uid()));

CREATE POLICY "Only admins can update activity types"
ON public.activity_types FOR UPDATE
USING (is_admin(auth.uid()));

CREATE POLICY "Only admins can delete activity types"
ON public.activity_types FOR DELETE
USING (is_admin(auth.uid()));

-- RLS for client_activity_types
CREATE POLICY "Users can view activity types for assigned clients"
ON public.client_activity_types FOR SELECT
USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Admins can manage client activity types"
ON public.client_activity_types FOR ALL
USING (is_admin(auth.uid()))
WITH CHECK (is_admin(auth.uid()));

-- RLS for marketing_activity_entries
CREATE POLICY "Users can view entries for assigned clients"
ON public.marketing_activity_entries FOR SELECT
USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Account managers and team leads can insert entries"
ON public.marketing_activity_entries FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager') OR has_role(auth.uid(), 'team_lead'))
);

CREATE POLICY "Account managers and team leads can update entries"
ON public.marketing_activity_entries FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager') OR has_role(auth.uid(), 'team_lead'))
);

CREATE POLICY "Only admins can delete entries"
ON public.marketing_activity_entries FOR DELETE
USING (is_admin(auth.uid()));

-- Create triggers for updated_at
CREATE TRIGGER update_activity_types_updated_at
  BEFORE UPDATE ON public.activity_types
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_marketing_activity_entries_updated_at
  BEFORE UPDATE ON public.marketing_activity_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();