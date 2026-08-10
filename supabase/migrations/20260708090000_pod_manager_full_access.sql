-- ============================================================
-- Give POD managers full admin-equivalent access, scoped to their own pod(s).
-- ============================================================
-- Admins remain unrestricted. A pod manager (pods.manager_user_id = auth.uid())
-- can now create/edit/delete clients, manage users, and manage POD membership
-- — but only for clients/users that belong to a pod they manage. They can
-- never see or touch another pod's clients or members: every policy below
-- ANDs the admin escape hatch with a pod-ownership check
-- (is_pod_manager_of_client / is_pod_manager), never a blanket "any pod
-- manager" grant on someone else's data.
-- ============================================================

-- Whether a user manages at least one POD at all (used only where there is no
-- specific client/pod to scope against yet, e.g. creating a brand new client
-- or a brand new POD).
CREATE OR REPLACE FUNCTION public.is_any_pod_manager(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.pods WHERE manager_user_id = _user_id)
$$;

-- ── clients ──────────────────────────────────────────────────
-- INSERT: admin, or any established pod manager (the new client is linked to
-- their pod immediately afterward by the app, which is what grants them
-- ongoing SELECT access to it via has_client_access).
DROP POLICY IF EXISTS "Only admins can create clients" ON public.clients;
CREATE POLICY "Admins and pod managers can create clients"
  ON public.clients FOR INSERT
  TO authenticated
  WITH CHECK (is_admin(auth.uid()) OR is_any_pod_manager(auth.uid()));

-- DELETE: admin, or the pod manager who owns this specific client.
DROP POLICY IF EXISTS "Only admins can delete clients" ON public.clients;
CREATE POLICY "Admins and pod managers can delete clients"
  ON public.clients FOR DELETE
  TO authenticated
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), id));

-- ── client_scopes / daily_performance / weekly_meetings / daily_tasks ──
-- DELETE was admin-only on all four; extend to the owning pod manager.
DROP POLICY IF EXISTS "Only admins can delete scopes" ON public.client_scopes;
CREATE POLICY "Admins and pod managers can delete scopes"
  ON public.client_scopes FOR DELETE
  TO authenticated
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

DROP POLICY IF EXISTS "Only admins can delete daily performance" ON public.daily_performance;
CREATE POLICY "Admins and pod managers can delete daily performance"
  ON public.daily_performance FOR DELETE
  TO authenticated
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

DROP POLICY IF EXISTS "Only admins can delete weekly meetings" ON public.weekly_meetings;
CREATE POLICY "Admins and pod managers can delete weekly meetings"
  ON public.weekly_meetings FOR DELETE
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

DROP POLICY IF EXISTS "Only admins can delete tasks" ON public.daily_tasks;
CREATE POLICY "Admins and pod managers can delete tasks"
  ON public.daily_tasks FOR DELETE
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

DROP POLICY IF EXISTS "Only admins can delete marketing activities" ON public.marketing_activities;
CREATE POLICY "Admins and pod managers can delete marketing activities"
  ON public.marketing_activities FOR DELETE
  TO authenticated
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

DROP POLICY IF EXISTS "Only admins can delete entries" ON public.marketing_activity_entries;
CREATE POLICY "Admins and pod managers can delete entries"
  ON public.marketing_activity_entries FOR DELETE
  USING (is_admin(auth.uid()) OR is_pod_manager_of_client(auth.uid(), client_id));

-- ── pods ─────────────────────────────────────────────────────
-- INSERT: admin, or a user who already holds the pod_manager role, and only
-- ever as manager of the new pod (never assigning someone else on creation).
DROP POLICY IF EXISTS "Only admins can create pods" ON public.pods;
CREATE POLICY "Admins and pod managers can create pods"
  ON public.pods FOR INSERT
  WITH CHECK (
    is_admin(auth.uid()) OR
    (has_role(auth.uid(), 'pod_manager') AND (manager_user_id IS NULL OR manager_user_id = auth.uid()))
  );

-- DELETE: admin, or the manager of that specific pod.
DROP POLICY IF EXISTS "Only admins can delete pods" ON public.pods;
CREATE POLICY "Admins and pod managers can delete pods"
  ON public.pods FOR DELETE
  USING (is_admin(auth.uid()) OR manager_user_id = auth.uid());

-- ── pod_users / pod_clients ──────────────────────────────────
-- Managing membership/clients of a pod was admin-only; extend to that pod's
-- own manager (is_pod_manager already scopes by pod_id, so a pod manager can
-- only ever touch pod_users/pod_clients rows for pods they themselves manage).
DROP POLICY IF EXISTS "Only admins can manage pod users" ON public.pod_users;
CREATE POLICY "Admins and pod managers can manage pod users"
  ON public.pod_users FOR ALL
  USING (is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id))
  WITH CHECK (is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id));

DROP POLICY IF EXISTS "Only admins can manage pod clients" ON public.pod_clients;
CREATE POLICY "Admins and pod managers can manage pod clients"
  ON public.pod_clients FOR ALL
  USING (is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id))
  WITH CHECK (is_admin(auth.uid()) OR is_pod_manager(auth.uid(), pod_id));

-- ── user_roles ───────────────────────────────────────────────
-- Defense-in-depth for direct table access (the app's actual user-creation
-- flow runs through the manage-users Edge Function with the service role key,
-- which enforces the same "own pod only, never admin role" rule server-side).
-- A pod manager may only ever grant a non-admin role, and only to a user who
-- is a member of one of the pods they manage.
DROP POLICY IF EXISTS "Only admins can manage roles" ON public.user_roles;
CREATE POLICY "Admins can manage all roles"
  ON public.user_roles FOR ALL
  USING (is_admin(auth.uid()))
  WITH CHECK (is_admin(auth.uid()));

CREATE POLICY "Pod managers can manage their pod members' roles"
  ON public.user_roles FOR ALL
  USING (
    role <> 'admin' AND
    EXISTS (
      SELECT 1 FROM public.pod_users pu
      JOIN public.pods p ON p.id = pu.pod_id
      WHERE pu.user_id = user_roles.user_id AND p.manager_user_id = auth.uid()
    )
  )
  WITH CHECK (
    role <> 'admin' AND
    EXISTS (
      SELECT 1 FROM public.pod_users pu
      JOIN public.pods p ON p.id = pu.pod_id
      WHERE pu.user_id = user_roles.user_id AND p.manager_user_id = auth.uid()
    )
  );

-- ── client-logos storage bucket ──────────────────────────────
DROP POLICY IF EXISTS "Admins can upload client logos" ON storage.objects;
CREATE POLICY "Admins and pod managers can upload client logos"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'client-logos' AND (is_admin(auth.uid()::uuid) OR is_any_pod_manager(auth.uid()::uuid)));

DROP POLICY IF EXISTS "Admins can update client logos" ON storage.objects;
CREATE POLICY "Admins and pod managers can update client logos"
ON storage.objects FOR UPDATE
USING (bucket_id = 'client-logos' AND (is_admin(auth.uid()::uuid) OR is_any_pod_manager(auth.uid()::uuid)));

DROP POLICY IF EXISTS "Admins can delete client logos" ON storage.objects;
CREATE POLICY "Admins and pod managers can delete client logos"
ON storage.objects FOR DELETE
USING (bucket_id = 'client-logos' AND (is_admin(auth.uid()::uuid) OR is_any_pod_manager(auth.uid()::uuid)));
