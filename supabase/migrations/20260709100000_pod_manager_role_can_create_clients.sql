-- ============================================================
-- "Add New Client" was only available to pod managers who already own a pod
-- (is_any_pod_manager checks pods.manager_user_id). A user holding the
-- pod_manager role in user_roles but not yet assigned a pod (e.g. newly
-- onboarded) couldn't create clients at all. Broaden to cover both.
-- ============================================================

DROP POLICY IF EXISTS "Admins and pod managers can create clients" ON public.clients;
CREATE POLICY "Admins and pod managers can create clients"
  ON public.clients FOR INSERT
  TO authenticated
  WITH CHECK (
    is_admin(auth.uid())
    OR is_any_pod_manager(auth.uid())
    OR has_role(auth.uid(), 'pod_manager')
  );
