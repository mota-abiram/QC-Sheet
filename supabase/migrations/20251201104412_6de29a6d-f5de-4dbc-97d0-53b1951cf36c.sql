-- Create role enum
CREATE TYPE public.app_role AS ENUM ('admin', 'team_lead', 'performance_team', 'account_manager');

-- Create profiles table
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Create user_roles table
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Create client_assignments table (for assigning clients to team members)
CREATE TABLE public.client_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  assigned_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_id, user_id)
);

ALTER TABLE public.client_assignments ENABLE ROW LEVEL SECURITY;

-- Security definer function to check roles
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- Function to check if user is admin
CREATE OR REPLACE FUNCTION public.is_admin(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'admin')
$$;

-- Function to check if user has access to a client
CREATE OR REPLACE FUNCTION public.has_client_access(_user_id UUID, _client_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    -- Admin and Team Lead have access to all clients
    public.has_role(_user_id, 'admin') OR 
    public.has_role(_user_id, 'team_lead') OR
    -- Or user is assigned to this specific client
    EXISTS (
      SELECT 1 FROM public.client_assignments 
      WHERE user_id = _user_id AND client_id = _client_id
    )
  )
$$;

-- Trigger to create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    new.id, 
    new.email,
    new.raw_user_meta_data->>'full_name'
  );
  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- RLS Policies for profiles
CREATE POLICY "Users can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- RLS Policies for user_roles
CREATE POLICY "Anyone can view roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Only admins can manage roles"
  ON public.user_roles FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- RLS Policies for client_assignments
CREATE POLICY "Users can view all assignments"
  ON public.client_assignments FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Only admins can manage assignments"
  ON public.client_assignments FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Update RLS policies for existing tables
-- Clients table
DROP POLICY IF EXISTS "Allow public read access to clients" ON public.clients;
DROP POLICY IF EXISTS "Allow public insert access to clients" ON public.clients;
DROP POLICY IF EXISTS "Allow public update access to clients" ON public.clients;
DROP POLICY IF EXISTS "Allow public delete access to clients" ON public.clients;

CREATE POLICY "Users can view assigned clients"
  ON public.clients FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), id));

CREATE POLICY "Only admins can create clients"
  ON public.clients FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Only admins can update clients"
  ON public.clients FOR UPDATE
  TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Only admins can delete clients"
  ON public.clients FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Client scopes
DROP POLICY IF EXISTS "Allow public read access to client_scopes" ON public.client_scopes;
DROP POLICY IF EXISTS "Allow public insert access to client_scopes" ON public.client_scopes;
DROP POLICY IF EXISTS "Allow public update access to client_scopes" ON public.client_scopes;
DROP POLICY IF EXISTS "Allow public delete access to client_scopes" ON public.client_scopes;

CREATE POLICY "Users can view scopes for assigned clients"
  ON public.client_scopes FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Admins can insert scopes"
  ON public.client_scopes FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Admins and performance team can update scopes"
  ON public.client_scopes FOR UPDATE
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND 
    (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'performance_team'))
  );

CREATE POLICY "Only admins can delete scopes"
  ON public.client_scopes FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Daily performance
DROP POLICY IF EXISTS "Allow public read access to daily_performance" ON public.daily_performance;
DROP POLICY IF EXISTS "Allow public insert access to daily_performance" ON public.daily_performance;
DROP POLICY IF EXISTS "Allow public update access to daily_performance" ON public.daily_performance;
DROP POLICY IF EXISTS "Allow public delete access to daily_performance" ON public.daily_performance;

CREATE POLICY "Users can view performance for assigned clients"
  ON public.daily_performance FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Performance team can insert daily performance"
  ON public.daily_performance FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id) AND
    (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'performance_team') OR public.has_role(auth.uid(), 'team_lead'))
  );

CREATE POLICY "Performance team can update daily performance"
  ON public.daily_performance FOR UPDATE
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND
    (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'performance_team') OR public.has_role(auth.uid(), 'team_lead'))
  );

CREATE POLICY "Only admins can delete daily performance"
  ON public.daily_performance FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));

-- Marketing activities
DROP POLICY IF EXISTS "Allow public read access to marketing_activities" ON public.marketing_activities;
DROP POLICY IF EXISTS "Allow public insert access to marketing_activities" ON public.marketing_activities;
DROP POLICY IF EXISTS "Allow public update access to marketing_activities" ON public.marketing_activities;
DROP POLICY IF EXISTS "Allow public delete access to marketing_activities" ON public.marketing_activities;

CREATE POLICY "Users can view activities for assigned clients"
  ON public.marketing_activities FOR SELECT
  TO authenticated
  USING (public.has_client_access(auth.uid(), client_id));

CREATE POLICY "Account managers can insert marketing activities"
  ON public.marketing_activities FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_client_access(auth.uid(), client_id) AND
    (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'account_manager') OR public.has_role(auth.uid(), 'team_lead'))
  );

CREATE POLICY "Account managers can update marketing activities"
  ON public.marketing_activities FOR UPDATE
  TO authenticated
  USING (
    public.has_client_access(auth.uid(), client_id) AND
    (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'account_manager') OR public.has_role(auth.uid(), 'team_lead'))
  );

CREATE POLICY "Only admins can delete marketing activities"
  ON public.marketing_activities FOR DELETE
  TO authenticated
  USING (public.is_admin(auth.uid()));