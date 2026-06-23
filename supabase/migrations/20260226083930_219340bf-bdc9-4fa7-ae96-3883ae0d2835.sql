-- Fix has_client_access to also check if user is pod manager of a pod containing the client
CREATE OR REPLACE FUNCTION public.has_client_access(_user_id uuid, _client_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.has_role(_user_id, 'admin') OR 
    public.has_role(_user_id, 'team_lead') OR
    EXISTS (
      SELECT 1 FROM public.client_assignments 
      WHERE user_id = _user_id AND client_id = _client_id
    ) OR
    EXISTS (
      SELECT 1 FROM public.pods p
      JOIN public.pod_clients pc ON p.id = pc.pod_id
      WHERE p.manager_user_id = _user_id AND pc.client_id = _client_id
    ) OR
    EXISTS (
      SELECT 1 FROM public.pod_users pu
      JOIN public.pod_clients pc ON pu.pod_id = pc.pod_id
      WHERE pu.user_id = _user_id AND pc.client_id = _client_id
      AND NOT EXISTS (
        SELECT 1 FROM public.pod_member_client_exclusions ex
        WHERE ex.pod_id = pu.pod_id 
          AND ex.user_id = _user_id 
          AND ex.client_id = _client_id
      )
    )
  )
$$;

-- Fix marketing_activities RLS
DROP POLICY IF EXISTS "Account managers and team leads can insert marketing activities" ON public.marketing_activities;
CREATE POLICY "Account managers and team leads can insert marketing activities" ON public.marketing_activities
  FOR INSERT WITH CHECK (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Account managers and team leads can update marketing activities" ON public.marketing_activities;
CREATE POLICY "Account managers and team leads can update marketing activities" ON public.marketing_activities
  FOR UPDATE USING (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- Fix marketing_activity_entries RLS
DROP POLICY IF EXISTS "Account managers and team leads can insert entries" ON public.marketing_activity_entries;
CREATE POLICY "Account managers and team leads can insert entries" ON public.marketing_activity_entries
  FOR INSERT WITH CHECK (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Account managers and team leads can update entries" ON public.marketing_activity_entries;
CREATE POLICY "Account managers and team leads can update entries" ON public.marketing_activity_entries
  FOR UPDATE USING (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- Fix daily_performance RLS
DROP POLICY IF EXISTS "Performance team can insert daily performance" ON public.daily_performance;
CREATE POLICY "Performance team can insert daily performance" ON public.daily_performance
  FOR INSERT WITH CHECK (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'performance_team'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Performance team can update daily performance" ON public.daily_performance;
CREATE POLICY "Performance team can update daily performance" ON public.daily_performance
  FOR UPDATE USING (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'performance_team'::app_role) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- Fix daily_tasks RLS
DROP POLICY IF EXISTS "Admins and team leads can insert tasks" ON public.daily_tasks;
CREATE POLICY "Admins and team leads can insert tasks" ON public.daily_tasks
  FOR INSERT WITH CHECK (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Admins and team leads can update tasks" ON public.daily_tasks;
CREATE POLICY "Admins and team leads can update tasks" ON public.daily_tasks
  FOR UPDATE USING (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- Fix weekly_meetings RLS
DROP POLICY IF EXISTS "Team leads and admins can insert weekly meetings" ON public.weekly_meetings;
CREATE POLICY "Team leads and admins can insert weekly meetings" ON public.weekly_meetings
  FOR INSERT WITH CHECK (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

DROP POLICY IF EXISTS "Team leads and admins can update weekly meetings" ON public.weekly_meetings;
CREATE POLICY "Team leads and admins can update weekly meetings" ON public.weekly_meetings
  FOR UPDATE USING (
    has_client_access(auth.uid(), client_id) AND (
      is_admin(auth.uid()) OR 
      has_role(auth.uid(), 'team_lead'::app_role) OR 
      has_role(auth.uid(), 'account_manager'::app_role) OR
      is_pod_manager_of_client(auth.uid(), client_id)
    )
  );

-- Fix client_activity_types
DROP POLICY IF EXISTS "Admins can manage client activity types" ON public.client_activity_types;
CREATE POLICY "Admins and pod managers can manage client activity types" ON public.client_activity_types
  FOR ALL USING (
    is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id)
  ) WITH CHECK (
    is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id)
  );