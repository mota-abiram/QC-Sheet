-- Recurring task templates
CREATE TABLE public.recurring_tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  assigned_user_id UUID NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('account_manager', 'performance_marketer', 'other')),
  task_description TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX idx_recurring_tasks_client ON public.recurring_tasks(client_id, is_active);

-- Link daily_tasks instances back to their recurring template
ALTER TABLE public.daily_tasks
  ADD COLUMN recurring_task_id UUID REFERENCES public.recurring_tasks(id) ON DELETE SET NULL;

CREATE INDEX idx_daily_tasks_recurring ON public.daily_tasks(recurring_task_id, task_date);

-- RLS
ALTER TABLE public.recurring_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage recurring tasks"
  ON public.recurring_tasks
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
