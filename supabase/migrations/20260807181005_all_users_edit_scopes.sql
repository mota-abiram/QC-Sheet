-- Open up editing of client monthly budget/targets/leads (client_scopes) to
-- any user with access to the client, regardless of role — previously only
-- admin, performance_team, team_lead, and pod managers could write here.
-- has_client_access still gates this to users who can actually see the
-- client (pod members, assigned account managers, etc.), so this isn't a
-- fully public write — just a role-restriction removal.
DROP POLICY IF EXISTS "Authorized roles can insert scopes" ON public.client_scopes;
CREATE POLICY "Any user with client access can insert scopes"
ON public.client_scopes FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id)
);

DROP POLICY IF EXISTS "Authorized roles can update scopes" ON public.client_scopes;
CREATE POLICY "Any user with client access can update scopes"
ON public.client_scopes FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id)
);
