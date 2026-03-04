
-- Security definer function to check if user is a project member
CREATE OR REPLACE FUNCTION public.is_project_member(_user_id uuid, _project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members
    WHERE user_id = _user_id AND project_id = _project_id
  )
$$;

-- Project members can view their assigned projects
CREATE POLICY "Project members can view assigned projects"
ON public.projects FOR SELECT
USING (is_project_member(auth.uid(), id));

-- Project members can view workflows in their projects
CREATE POLICY "Project members can view project workflows"
ON public.workflows FOR SELECT
USING (is_project_member(auth.uid(), project_id));

-- Project members can view stages in their project workflows
CREATE POLICY "Project members can view project stages"
ON public.stages FOR SELECT
USING (EXISTS (
  SELECT 1 FROM workflows w
  WHERE w.id = stages.workflow_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view steps in their project workflows
CREATE POLICY "Project members can view project steps"
ON public.steps FOR SELECT
USING (EXISTS (
  SELECT 1 FROM workflows w
  WHERE w.id = steps.workflow_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view edges in their project workflows
CREATE POLICY "Project members can view project edges"
ON public.edges FOR SELECT
USING (EXISTS (
  SELECT 1 FROM workflows w
  WHERE w.id = edges.workflow_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view step input artifacts
CREATE POLICY "Project members can view step input artifacts"
ON public.step_input_artifacts FOR SELECT
USING (EXISTS (
  SELECT 1 FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  WHERE s.id = step_input_artifacts.step_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view step output artifacts
CREATE POLICY "Project members can view step output artifacts"
ON public.step_output_artifacts FOR SELECT
USING (EXISTS (
  SELECT 1 FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  WHERE s.id = step_output_artifacts.step_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view step domain ontologies
CREATE POLICY "Project members can view step domain ontologies"
ON public.step_domain_ontologies FOR SELECT
USING (EXISTS (
  SELECT 1 FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  WHERE s.id = step_domain_ontologies.step_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view agents in their project steps
CREATE POLICY "Project members can view project agents"
ON public.agents FOR SELECT
USING (EXISTS (
  SELECT 1 FROM steps s
  JOIN workflows w ON w.id = s.workflow_id
  WHERE s.id = agents.step_id
  AND is_project_member(auth.uid(), w.project_id)
));

-- Project members can view artifacts from the domain of their project
CREATE POLICY "Project members can view domain artifacts"
ON public.artifacts FOR SELECT
USING (EXISTS (
  SELECT 1 FROM projects p
  WHERE p.domain_id = artifacts.domain_id
  AND is_project_member(auth.uid(), p.id)
));

-- Project members can view ontologies from the domain of their project
CREATE POLICY "Project members can view domain ontologies"
ON public.ontologies FOR SELECT
USING (EXISTS (
  SELECT 1 FROM projects p
  WHERE p.domain_id = ontologies.domain_id
  AND is_project_member(auth.uid(), p.id)
));
