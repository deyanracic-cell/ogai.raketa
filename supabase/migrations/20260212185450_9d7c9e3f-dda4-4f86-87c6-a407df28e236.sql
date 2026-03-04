
-- Add super admin policies for ontologies (matching pattern from artifacts, domains, projects)
CREATE POLICY "Super admins can manage all ontologies"
ON public.ontologies
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can view all ontologies"
ON public.ontologies
FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));
