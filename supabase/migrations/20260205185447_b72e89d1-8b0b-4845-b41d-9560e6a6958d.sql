-- Add domain_id to ontologies table
ALTER TABLE public.ontologies 
ADD COLUMN domain_id uuid REFERENCES public.domains(id) ON DELETE CASCADE;

-- Create junction table for artifact-ontology relationship
CREATE TABLE public.artifact_ontologies (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  artifact_id uuid NOT NULL REFERENCES public.artifacts(id) ON DELETE CASCADE,
  ontology_id uuid NOT NULL REFERENCES public.ontologies(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(artifact_id, ontology_id)
);

-- Enable RLS
ALTER TABLE public.artifact_ontologies ENABLE ROW LEVEL SECURITY;

-- RLS policies for artifact_ontologies
CREATE POLICY "Account members can view artifact ontologies"
ON public.artifact_ontologies
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = artifact_ontologies.artifact_id 
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage artifact ontologies"
ON public.artifact_ontologies
FOR ALL
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = artifact_ontologies.artifact_id 
  AND is_account_member(auth.uid(), d.account_id)
));

-- Migrate existing data: set domain_id from artifact's domain
UPDATE public.ontologies o
SET domain_id = (
  SELECT a.domain_id FROM public.artifacts a WHERE a.id = o.artifact_id
)
WHERE o.domain_id IS NULL;

-- Create artifact_ontologies entries for existing relationships
INSERT INTO public.artifact_ontologies (artifact_id, ontology_id)
SELECT artifact_id, id FROM public.ontologies
WHERE artifact_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Now make domain_id NOT NULL after migration
ALTER TABLE public.ontologies 
ALTER COLUMN domain_id SET NOT NULL;

-- Update RLS for ontologies to use domain_id
DROP POLICY IF EXISTS "Account members can view ontologies" ON public.ontologies;
DROP POLICY IF EXISTS "Account members can manage ontologies" ON public.ontologies;

CREATE POLICY "Account members can view ontologies"
ON public.ontologies
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM domains d
  WHERE d.id = ontologies.domain_id 
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage ontologies"
ON public.ontologies
FOR ALL
USING (EXISTS (
  SELECT 1 FROM domains d
  WHERE d.id = ontologies.domain_id 
  AND is_account_member(auth.uid(), d.account_id)
));