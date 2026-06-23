
-- Fix pods UPDATE policy to not require pod_manager role
DROP POLICY IF EXISTS "Admins and pod managers can update pods" ON public.pods;
CREATE POLICY "Admins and pod managers can update pods" ON public.pods
  FOR UPDATE USING (
    is_admin(auth.uid()) OR (manager_user_id = auth.uid())
  );
