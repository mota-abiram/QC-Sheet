-- Create daily_tasks table for task management
CREATE TABLE public.daily_tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  assigned_user_id UUID NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('account_manager', 'performance_marketer', 'other')),
  task_description TEXT NOT NULL,
  task_date DATE NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMP WITH TIME ZONE,
  carried_forward_from UUID REFERENCES public.daily_tasks(id),
  created_by UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create index for faster queries
CREATE INDEX idx_daily_tasks_client_date ON public.daily_tasks(client_id, task_date DESC);
CREATE INDEX idx_daily_tasks_user_date ON public.daily_tasks(assigned_user_id, task_date DESC);
CREATE INDEX idx_daily_tasks_category ON public.daily_tasks(category);

-- Enable RLS
ALTER TABLE public.daily_tasks ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view tasks for assigned clients"
ON public.daily_tasks FOR SELECT
USING (has_client_access(auth.uid(), client_id));

CREATE POLICY "Admins and team leads can insert tasks"
ON public.daily_tasks FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'team_lead'::app_role))
);

CREATE POLICY "Admins and team leads can update tasks"
ON public.daily_tasks FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'team_lead'::app_role))
);

CREATE POLICY "Only admins can delete tasks"
ON public.daily_tasks FOR DELETE
USING (is_admin(auth.uid()));

-- Add trigger for updated_at
CREATE TRIGGER update_daily_tasks_updated_at
BEFORE UPDATE ON public.daily_tasks
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();