-- Update RLS policies to allow team_lead to edit both budget and marketing activities

-- Drop existing policies for client_scopes
DROP POLICY IF EXISTS "Admins and performance team can update scopes" ON client_scopes;
DROP POLICY IF EXISTS "Admins and performance team can insert scopes" ON client_scopes;

-- Recreate with team_lead access
CREATE POLICY "Admins, performance team, and team leads can update scopes"
ON client_scopes
FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'performance_team') OR has_role(auth.uid(), 'team_lead'))
);

CREATE POLICY "Admins, performance team, and team leads can insert scopes"
ON client_scopes
FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'performance_team') OR has_role(auth.uid(), 'team_lead'))
);

-- Drop existing policies for marketing_activities
DROP POLICY IF EXISTS "Account managers can insert marketing activities" ON marketing_activities;
DROP POLICY IF EXISTS "Account managers can update marketing activities" ON marketing_activities;

-- Recreate with team_lead access
CREATE POLICY "Account managers and team leads can insert marketing activities"
ON marketing_activities
FOR INSERT
WITH CHECK (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager') OR has_role(auth.uid(), 'team_lead'))
);

CREATE POLICY "Account managers and team leads can update marketing activities"
ON marketing_activities
FOR UPDATE
USING (
  has_client_access(auth.uid(), client_id) AND 
  (is_admin(auth.uid()) OR has_role(auth.uid(), 'account_manager') OR has_role(auth.uid(), 'team_lead'))
);