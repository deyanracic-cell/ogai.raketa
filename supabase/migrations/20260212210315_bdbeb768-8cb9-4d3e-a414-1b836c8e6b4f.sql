
-- Super admin policies for stages
CREATE POLICY "Super admins can view all stages"
ON public.stages FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all stages"
ON public.stages FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for steps
CREATE POLICY "Super admins can view all steps"
ON public.steps FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all steps"
ON public.steps FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for edges
CREATE POLICY "Super admins can view all edges"
ON public.edges FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all edges"
ON public.edges FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));
