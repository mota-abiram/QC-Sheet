-- Active / inactive client status.
--
-- Lets a team flag a client as inactive (paused, churned, on hold) without
-- deleting its history. Existing clients stay active. Editing is covered by the
-- existing "Anyone with client access can update clients" UPDATE policy.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.clients.is_active IS 'false = client is paused/inactive; shown as Inactive on the dashboards. Data is kept.';
