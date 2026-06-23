-- Update RLS policies for client_scopes to enforce role-based access

-- Drop existing policies
DROP POLICY IF EXISTS "Admins and performance team can update scopes" ON client_scopes;
DROP POLICY IF EXISTS "Admins can insert scopes" ON client_scopes;

-- Recreate with proper role checks
-- Only admins and performance team can update scopes
CREATE POLICY "Admins and performance team can update scopes"
ON client_scopes
FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'performance_team'))
);

-- Only admins and performance team can insert scopes
CREATE POLICY "Admins and performance team can insert scopes"
ON client_scopes
FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'performance_team'))
);

-- Update marketing activities policies
DROP POLICY IF EXISTS "Account managers can insert marketing activities" ON marketing_activities;
DROP POLICY IF EXISTS "Account managers can update marketing activities" ON marketing_activities;

-- Account managers and admins can insert marketing activities
CREATE POLICY "Account managers can insert marketing activities"
ON marketing_activities
FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager'))
);

-- Account managers and admins can update marketing activities
CREATE POLICY "Account managers can update marketing activities"
ON marketing_activities
FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager'))
);