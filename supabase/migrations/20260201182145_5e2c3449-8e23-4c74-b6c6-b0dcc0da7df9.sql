-- Allow super admins to view all accounts
CREATE POLICY "Super admins can view all accounts"
ON public.accounts
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage all accounts
CREATE POLICY "Super admins can manage all accounts"
ON public.accounts
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to view all domains
CREATE POLICY "Super admins can view all domains"
ON public.domains
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage all domains
CREATE POLICY "Super admins can manage all domains"
ON public.domains
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to view all projects
CREATE POLICY "Super admins can view all projects"
ON public.projects
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage all projects
CREATE POLICY "Super admins can manage all projects"
ON public.projects
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to view all workflows
CREATE POLICY "Super admins can view all workflows"
ON public.workflows
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage all workflows
CREATE POLICY "Super admins can manage all workflows"
ON public.workflows
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to view all artifacts
CREATE POLICY "Super admins can view all artifacts"
ON public.artifacts
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage all artifacts
CREATE POLICY "Super admins can manage all artifacts"
ON public.artifacts
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Allow super admins to manage account members
CREATE POLICY "Super admins can manage all account members"
ON public.account_members
FOR ALL
USING (has_role(auth.uid(), 'admin'));