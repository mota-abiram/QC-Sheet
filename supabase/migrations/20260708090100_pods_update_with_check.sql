-- ============================================================
-- Close a privilege-escalation gap: the pods UPDATE policy had a USING clause
-- but no WITH CHECK, so a pod manager could reassign manager_user_id to a
-- different user (handing their pod to someone else). Add a WITH CHECK so a
-- non-admin update must still leave themselves as the manager.
-- ============================================================

DROP POLICY IF EXISTS "Admins and pod managers can update pods" ON public.pods;
CREATE POLICY "Admins and pod managers can update pods" ON public.pods
  FOR UPDATE
  USING (is_admin(auth.uid()) OR manager_user_id = auth.uid())
  WITH CHECK (is_admin(auth.uid()) OR manager_user_id = auth.uid());
