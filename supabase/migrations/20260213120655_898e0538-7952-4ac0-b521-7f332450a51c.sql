
-- Update has_client_access to also check pod membership
CREATE OR REPLACE FUNCTION public.has_client_access(_user_id uuid, _client_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT (
    -- Admin and Team Lead have access to all clients
    public.has_role(_user_id, 'admin') OR 
    public.has_role(_user_id, 'team_lead') OR
    -- User is assigned to this specific client
    EXISTS (
      SELECT 1 FROM public.client_assignments 
      WHERE user_id = _user_id AND client_id = _client_id
    ) OR
    -- User is in a pod that contains this client
    EXISTS (
      SELECT 1 FROM public.pod_users pu
      JOIN public.pod_clients pc ON pu.pod_id = pc.pod_id
      WHERE pu.user_id = _user_id AND pc.client_id = _client_id
    )
  )
$$;
