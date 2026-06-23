-- Allow Account Managers to update clients they have access to
DROP POLICY IF EXISTS "Admins and pod managers can update clients" ON public.clients;
CREATE POLICY "Admins, pod managers, and AMs can update clients"
ON public.clients FOR UPDATE
USING (
  is_admin(auth.uid()) 
  OR is_pod_manager_of_client(auth.uid(), id)
  OR (has_client_access(auth.uid(), id) AND has_role(auth.uid(), 'account_manager'))
);

-- Allow Account Managers to insert and update scopes for their clients
DROP POLICY IF EXISTS "Admins, performance team, and team leads can insert scopes" ON public.client_scopes;
CREATE POLICY "Authorized roles can insert scopes"
ON public.client_scopes FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND (
    is_admin(auth.uid()) 
    OR has_role(auth.uid(), 'performance_team') 
    OR has_role(auth.uid(), 'team_lead')
    OR has_role(auth.uid(), 'account_manager')
  )
);

DROP POLICY IF EXISTS "Admins, performance team, and team leads can update scopes" ON public.client_scopes;
CREATE POLICY "Authorized roles can update scopes"
ON public.client_scopes FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND (
    is_admin(auth.uid()) 
    OR has_role(auth.uid(), 'performance_team') 
    OR has_role(auth.uid(), 'team_lead')
    OR has_role(auth.uid(), 'account_manager')
  )
);