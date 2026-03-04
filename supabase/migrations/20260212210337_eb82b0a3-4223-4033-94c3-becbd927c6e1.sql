
-- Super admin policies for agents
CREATE POLICY "Super admins can view all agents"
ON public.agents FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all agents"
ON public.agents FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for artifact_ontologies
CREATE POLICY "Super admins can view all artifact ontologies"
ON public.artifact_ontologies FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all artifact ontologies"
ON public.artifact_ontologies FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for artifact_test_data
CREATE POLICY "Super admins can view all test data"
ON public.artifact_test_data FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all test data"
ON public.artifact_test_data FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for domain_tools
CREATE POLICY "Super admins can view all domain tools"
ON public.domain_tools FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all domain tools"
ON public.domain_tools FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for step_domain_ontologies
CREATE POLICY "Super admins can view all step ontologies"
ON public.step_domain_ontologies FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all step ontologies"
ON public.step_domain_ontologies FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for step_input_artifacts
CREATE POLICY "Super admins can view all step input artifacts"
ON public.step_input_artifacts FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all step input artifacts"
ON public.step_input_artifacts FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admin policies for step_output_artifacts
CREATE POLICY "Super admins can view all step output artifacts"
ON public.step_output_artifacts FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can manage all step output artifacts"
ON public.step_output_artifacts FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));
