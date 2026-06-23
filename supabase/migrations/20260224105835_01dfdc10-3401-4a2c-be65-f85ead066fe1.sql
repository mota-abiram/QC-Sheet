
-- Add manager_user_id column to pods table
ALTER TABLE public.pods ADD COLUMN IF NOT EXISTS manager_user_id uuid;

-- Create a function to check if user is manager of a specific pod
CREATE OR REPLACE FUNCTION public.is_pod_manager(_user_id uuid, _pod_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pods
    WHERE id = _pod_id AND manager_user_id = _user_id
  )
$$;

-- Create a function to check if user manages any pod containing a given client
CREATE OR REPLACE FUNCTION public.is_pod_manager_of_client(_user_id uuid, _client_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pods p
    JOIN public.pod_clients pc ON p.id = pc.pod_id
    WHERE p.manager_user_id = _user_id AND pc.client_id = _client_id
  )
$$;

-- Update clients UPDATE policy to also allow pod_managers to edit their clients
DROP POLICY IF EXISTS "Only admins can update clients" ON public.clients;
CREATE POLICY "Admins and pod managers can update clients"
ON public.clients
FOR UPDATE
USING (
  is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), id)
);

-- Update pods UPDATE policy to allow pod managers to update their own pod
DROP POLICY IF EXISTS "Only admins can update pods" ON public.pods;
CREATE POLICY "Admins and pod managers can update pods"
ON public.pods
FOR UPDATE
USING (
  is_admin(auth.uid()) OR (manager_user_id = auth.uid() AND has_role(auth.uid(), 'pod_manager'))
);
