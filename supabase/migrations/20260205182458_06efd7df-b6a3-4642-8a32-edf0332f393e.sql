-- Create a new table for ontologies (one artifact can have many ontologies)
-- Each ontology has: keywords (concept_cloud), graph (ttl_content), and test data

-- First, rename the existing ontology_modules table to keep data
ALTER TABLE ontology_modules RENAME TO ontology_modules_legacy;

-- Create new ontologies table with name and link to artifact
CREATE TABLE public.ontologies (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  artifact_id UUID NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Основная онтология',
  concept_cloud TEXT[] DEFAULT '{}'::text[],
  ttl_content TEXT,
  generated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create index for faster lookups
CREATE INDEX idx_ontologies_artifact_id ON public.ontologies(artifact_id);

-- Enable RLS
ALTER TABLE public.ontologies ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (similar to ontology_modules)
CREATE POLICY "Account members can view ontologies"
ON public.ontologies
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = ontologies.artifact_id 
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage ontologies"
ON public.ontologies
FOR ALL
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = ontologies.artifact_id 
  AND is_account_member(auth.uid(), d.account_id)
));

-- Update artifact_test_data to reference ontology instead of artifact
ALTER TABLE artifact_test_data 
ADD COLUMN ontology_id UUID REFERENCES ontologies(id) ON DELETE CASCADE;

-- Create index
CREATE INDEX idx_artifact_test_data_ontology_id ON public.artifact_test_data(ontology_id);

-- Migrate existing data: create ontologies from legacy table
INSERT INTO ontologies (id, artifact_id, name, concept_cloud, ttl_content, generated_at, created_at, updated_at)
SELECT 
  id,
  artifact_id,
  'Основная онтология',
  COALESCE(concept_cloud, '{}'::text[]),
  ttl_content,
  generated_at,
  generated_at as created_at,
  generated_at as updated_at
FROM ontology_modules_legacy;

-- Update test data to link to migrated ontologies
UPDATE artifact_test_data atd
SET ontology_id = o.id
FROM ontologies o
WHERE atd.artifact_id = o.artifact_id;

-- Create trigger for updated_at
CREATE TRIGGER update_ontologies_updated_at
BEFORE UPDATE ON public.ontologies
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Drop the legacy table after migration
DROP TABLE ontology_modules_legacy;