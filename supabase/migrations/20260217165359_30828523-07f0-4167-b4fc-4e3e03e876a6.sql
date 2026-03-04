
-- Table: step_tools (Tool привязан к шагу целиком — tools доступны агенту через tool_calling)
CREATE TABLE public.step_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id uuid NOT NULL REFERENCES public.steps(id) ON DELETE CASCADE,
  domain_tool_id uuid NOT NULL REFERENCES public.domain_tools(id) ON DELETE CASCADE,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(step_id, domain_tool_id)
);

ALTER TABLE public.step_tools ENABLE ROW LEVEL SECURITY;

-- RLS: Account members
CREATE POLICY "Account members can manage step tools"
  ON public.step_tools FOR ALL
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_tools.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

CREATE POLICY "Account members can view step tools"
  ON public.step_tools FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_tools.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

CREATE POLICY "Project members can view step tools"
  ON public.step_tools FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    WHERE s.id = step_tools.step_id
    AND is_project_member(auth.uid(), w.project_id)
  ));

CREATE POLICY "Super admins can manage all step tools"
  ON public.step_tools FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can view all step tools"
  ON public.step_tools FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Table: step_artifact_tools (Tool привязан к конкретному артефакту на шаге)
CREATE TABLE public.step_artifact_tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id uuid NOT NULL REFERENCES public.steps(id) ON DELETE CASCADE,
  artifact_id uuid NOT NULL REFERENCES public.artifacts(id) ON DELETE CASCADE,
  domain_tool_id uuid NOT NULL REFERENCES public.domain_tools(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('input', 'output')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(step_id, artifact_id, domain_tool_id)
);

ALTER TABLE public.step_artifact_tools ENABLE ROW LEVEL SECURITY;

-- RLS: Account members
CREATE POLICY "Account members can manage step artifact tools"
  ON public.step_artifact_tools FOR ALL
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_artifact_tools.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

CREATE POLICY "Account members can view step artifact tools"
  ON public.step_artifact_tools FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_artifact_tools.step_id
    AND is_account_member(auth.uid(), d.account_id)
  ));

CREATE POLICY "Project members can view step artifact tools"
  ON public.step_artifact_tools FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    WHERE s.id = step_artifact_tools.step_id
    AND is_project_member(auth.uid(), w.project_id)
  ));

CREATE POLICY "Super admins can manage all step artifact tools"
  ON public.step_artifact_tools FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Super admins can view all step artifact tools"
  ON public.step_artifact_tools FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));
