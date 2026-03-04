-- Create table for multiple input artifacts per step (similar to step_output_artifacts)
CREATE TABLE public.step_input_artifacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    step_id uuid NOT NULL REFERENCES public.steps(id) ON DELETE CASCADE,
    artifact_id uuid NOT NULL REFERENCES public.artifacts(id) ON DELETE CASCADE,
    UNIQUE (step_id, artifact_id)
);

-- Enable RLS
ALTER TABLE public.step_input_artifacts ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (same pattern as step_output_artifacts)
CREATE POLICY "Account members can view step input artifacts" 
ON public.step_input_artifacts 
FOR SELECT 
USING (EXISTS (
    SELECT 1
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_input_artifacts.step_id 
    AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage step input artifacts" 
ON public.step_input_artifacts 
FOR ALL 
USING (EXISTS (
    SELECT 1
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = step_input_artifacts.step_id 
    AND is_account_member(auth.uid(), d.account_id)
));

-- Migrate existing data from steps.input_artifact_id to the new table
INSERT INTO public.step_input_artifacts (step_id, artifact_id)
SELECT id, input_artifact_id 
FROM public.steps 
WHERE input_artifact_id IS NOT NULL;

-- Remove the old column (after data migration)
ALTER TABLE public.steps DROP COLUMN input_artifact_id;