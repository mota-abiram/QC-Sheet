-- Create weekly_meetings table to store weekly meeting data for clients
CREATE TABLE public.weekly_meetings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL,
  week_number INTEGER NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  week_start_date DATE NOT NULL,
  week_end_date DATE NOT NULL,
  
  -- Input metrics (user enters these)
  hook_rate_actual NUMERIC DEFAULT NULL,
  hold_rate_actual NUMERIC DEFAULT NULL,
  ctr_actual NUMERIC DEFAULT NULL,
  cpl_actual NUMERIC DEFAULT NULL,
  quality_percent_actual NUMERIC DEFAULT NULL,
  cost_per_site_visit_actual NUMERIC DEFAULT NULL,
  weekly_seo_rankings_actual NUMERIC DEFAULT NULL,
  engagement_actual NUMERIC DEFAULT NULL,
  traffic_movement_actual NUMERIC DEFAULT NULL,
  scope_vs_deliverable_actual NUMERIC DEFAULT NULL,
  
  -- Notes field for additional comments
  notes TEXT DEFAULT NULL,
  
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  
  UNIQUE(client_id, week_number, month, year)
);

-- Enable RLS
ALTER TABLE public.weekly_meetings ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Users can view weekly meetings for assigned clients"
ON public.weekly_meetings
FOR SELECT
USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Team leads and admins can insert weekly meetings"
ON public.weekly_meetings
FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'team_lead'::app_role) OR has_role(auth.uid(), 'account_manager'::app_role))
);

CREATE POLICY "Team leads and admins can update weekly meetings"
ON public.weekly_meetings
FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'team_lead'::app_role) OR has_role(auth.uid(), 'account_manager'::app_role))
);

CREATE POLICY "Only admins can delete weekly meetings"
ON public.weekly_meetings
FOR DELETE
USING (is_admin(auth.uid()));

-- Create trigger for updated_at
CREATE TRIGGER update_weekly_meetings_updated_at
BEFORE UPDATE ON public.weekly_meetings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();