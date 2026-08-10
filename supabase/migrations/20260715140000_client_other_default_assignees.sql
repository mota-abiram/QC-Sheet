-- ============================================================
-- The "Other" assignee field on the Daily Meetings task board
-- (DailyMeetingSection.tsx) had no persistence at all — unlike Account
-- Manager / Performance Marketer, which auto-populate from
-- client_assignments + user_roles, "Other" reset to empty every time you
-- switched clients or reloaded, forcing a re-pick every day.
--
-- This is intentionally a NEW table rather than reusing client_assignments:
-- that table's rows are classified into account_manager/performance_marketer
-- purely by the assigned user's GLOBAL role (see useDailyTasks.fetchAssignedUsers),
-- so writing an "Other" row there would misclassify anyone who also happens
-- to hold one of those roles, and would collide with its
-- UNIQUE(client_id, user_id) constraint if they were already linked for a
-- real AM/PM reason.
-- ============================================================

CREATE TABLE public.client_other_default_assignees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(client_id, user_id)
);

ALTER TABLE public.client_other_default_assignees ENABLE ROW LEVEL SECURITY;

-- Same visibility as the client's own data.
CREATE POLICY "Users can view other-default assignees for accessible clients"
  ON public.client_other_default_assignees FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

-- Same write boundary as daily_tasks — whoever can assign tasks for this
-- client can set who defaults into the Other field.
CREATE POLICY "Admins, team leads and pod managers can manage other-default assignees"
  ON public.client_other_default_assignees FOR ALL
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND (
      public.is_admin(auth.uid()) OR
      public.has_role(auth.uid(), 'team_lead'::app_role) OR
      public.is_pod_manager_of_client(auth.uid(), client_id)
    )
  )
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id) AND (
      public.is_admin(auth.uid()) OR
      public.has_role(auth.uid(), 'team_lead'::app_role) OR
      public.is_pod_manager_of_client(auth.uid(), client_id)
    )
  );
