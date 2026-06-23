-- Revert: Remove AM from client update policy, keep only admin + pod manager
DROP POLICY IF EXISTS "Admins, pod managers, and AMs can update clients" ON public.clients;
CREATE POLICY "Admins and pod managers can update clients"
ON public.clients FOR UPDATE
USING (
  is_admin(auth.uid()) 
  OR is_pod_manager_of_client(auth.uid(), id)
);

-- Revert: Remove AM from scope insert, keep admin + performance_team + team_lead + pod_manager
DROP POLICY IF EXISTS "Authorized roles can insert scopes" ON public.client_scopes;
CREATE POLICY "Authorized roles can insert scopes"
ON public.client_scopes FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND (
    is_admin(auth.uid()) 
    OR has_role(auth.uid(), 'performance_team') 
    OR has_role(auth.uid(), 'team_lead')
    OR is_pod_manager_of_client(auth.uid(), client_id)
  )
);

DROP POLICY IF EXISTS "Authorized roles can update scopes" ON public.client_scopes;
CREATE POLICY "Authorized roles can update scopes"
ON public.client_scopes FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND (
    is_admin(auth.uid()) 
    OR has_role(auth.uid(), 'performance_team') 
    OR has_role(auth.uid(), 'team_lead')
    OR is_pod_manager_of_client(auth.uid(), client_id)
  )
);