-- Add content_targets column to store monthly content targets per activity
ALTER TABLE client_scopes 
ADD COLUMN content_targets jsonb DEFAULT '{}'::jsonb;

-- Drop the old content_scope column as we're replacing it with content_targets
ALTER TABLE client_scopes 
DROP COLUMN content_scope;