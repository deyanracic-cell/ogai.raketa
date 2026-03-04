
-- Create project_members table
CREATE TABLE public.project_members (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'editor', 'admin')),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

-- Enable RLS
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;

-- Account members who own the project's domain can manage project members
CREATE POLICY "Account members can view project members"
ON public.project_members FOR SELECT
USING (EXISTS (
  SELECT 1 FROM projects p
  JOIN domains d ON d.id = p.domain_id
  WHERE p.id = project_members.project_id
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account admins can manage project members"
ON public.project_members FOR ALL
USING (EXISTS (
  SELECT 1 FROM projects p
  JOIN domains d ON d.id = p.domain_id
  JOIN account_members am ON am.account_id = d.account_id AND am.user_id = auth.uid()
  WHERE p.id = project_members.project_id
  AND am.role = 'admin'
));

-- Super admins
CREATE POLICY "Super admins can view all project members"
ON public.project_members FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all project members"
ON public.project_members FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_project_members_updated_at
BEFORE UPDATE ON public.project_members
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
