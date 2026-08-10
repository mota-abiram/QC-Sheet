-- ============================================================
-- Let any user who can already see a client also edit its details — not just
-- admins and pod managers. has_client_access already scopes correctly to:
-- admins, team leads (all clients), pod managers/members of a pod containing
-- the client (minus exclusions), and anyone individually assigned to the
-- client via client_assignments (account managers, performance marketers).
-- So "can view it" and "can edit it" become the same boundary — no one edits
-- a client they can't already see, but everyone who legitimately works on a
-- client no longer has to route edits through an admin.
-- ============================================================

DROP POLICY IF EXISTS "Admins and pod managers can update clients" ON public.clients;
CREATE POLICY "Anyone with client access can update clients"
ON public.clients FOR UPDATE
USING (has_client_access(auth.uid(), id));
