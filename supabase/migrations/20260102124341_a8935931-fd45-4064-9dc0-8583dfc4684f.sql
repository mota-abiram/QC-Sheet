-- Create pods table
CREATE TABLE public.pods (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS on pods
ALTER TABLE public.pods ENABLE ROW LEVEL SECURITY;

-- Create pod_users junction table (users belong to pods)
CREATE TABLE public.pod_users (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  pod_id uuid NOT NULL REFERENCES public.pods(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(pod_id, user_id)
);

-- Enable RLS on pod_users
ALTER TABLE public.pod_users ENABLE ROW LEVEL SECURITY;

-- Create pod_clients junction table (clients belong to pods)
CREATE TABLE public.pod_clients (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  pod_id uuid NOT NULL REFERENCES public.pods(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(pod_id, client_id)
);

-- Enable RLS on pod_clients
ALTER TABLE public.pod_clients ENABLE ROW LEVEL SECURITY;

-- RLS Policies for pods table
CREATE POLICY "Anyone can view pods" ON public.pods FOR SELECT USING (true);
CREATE POLICY "Only admins can create pods" ON public.pods FOR INSERT WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "Only admins can update pods" ON public.pods FOR UPDATE USING (is_admin(auth.uid()));
CREATE POLICY "Only admins can delete pods" ON public.pods FOR DELETE USING (is_admin(auth.uid()));

-- RLS Policies for pod_users table
CREATE POLICY "Anyone can view pod users" ON public.pod_users FOR SELECT USING (true);
CREATE POLICY "Only admins can manage pod users" ON public.pod_users FOR ALL USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));

-- RLS Policies for pod_clients table
CREATE POLICY "Anyone can view pod clients" ON public.pod_clients FOR SELECT USING (true);
CREATE POLICY "Only admins can manage pod clients" ON public.pod_clients FOR ALL USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));

-- Create trigger for updating pods updated_at
CREATE TRIGGER update_pods_updated_at
  BEFORE UPDATE ON public.pods
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();