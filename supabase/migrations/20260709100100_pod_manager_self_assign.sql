-- ============================================================
-- client_assignments INSERT was admin-only, so the "assign myself to the
-- client I just created" fallback (for pod managers with no pod yet) would
-- have silently failed under RLS. Add a narrow carve-out: a pod manager may
-- insert an assignment row for THEMSELVES only — never for another user.
-- ============================================================

DROP POLICY IF EXISTS "Only admins can manage assignments" ON public.client_assignments;

CREATE POLICY "Admins can manage all assignments"
  ON public.client_assignments FOR ALL
  USING (is_admin(auth.uid()))
  WITH CHECK (is_admin(auth.uid()));

CREATE POLICY "Pod managers can self-assign to clients"
  ON public.client_assignments FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (is_any_pod_manager(auth.uid()) OR has_role(auth.uid(), 'pod_manager'))
  );
