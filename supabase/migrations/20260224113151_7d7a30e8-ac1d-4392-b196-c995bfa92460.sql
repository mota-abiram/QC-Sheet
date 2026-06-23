-- Table to store exclusions: pod manager hides specific clients from specific members
CREATE TABLE public.pod_member_client_exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_id uuid NOT NULL REFERENCES public.pods(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (pod_id, user_id, client_id)
);

ALTER TABLE public.pod_member_client_exclusions ENABLE ROW LEVEL SECURITY;

-- Anyone can view exclusions (needed for client access checks)
CREATE POLICY "Anyone can view exclusions"
ON public.pod_member_client_exclusions FOR SELECT
USING (true);

-- Admins and pod managers of the pod can manage exclusions
CREATE POLICY "Admins and pod managers can insert exclusions"
ON public.pod_member_client_exclusions FOR INSERT
WITH CHECK (
  is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id)
);

CREATE POLICY "Admins and pod managers can delete exclusions"
ON public.pod_member_client_exclusions FOR DELETE
USING (
  is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id)
);

-- Update has_client_access to respect exclusions
CREATE OR REPLACE FUNCTION public.has_client_access(_user_id uuid, _client_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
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
    -- User is in a pod that contains this client AND not excluded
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