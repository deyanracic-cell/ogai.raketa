-- Create artifact_test_data table
CREATE TABLE public.artifact_test_data (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  artifact_id UUID NOT NULL REFERENCES public.artifacts(id) ON DELETE CASCADE,
  input_data TEXT NOT NULL DEFAULT '',
  query TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.artifact_test_data ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Account members can view test data"
ON public.artifact_test_data
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = artifact_test_data.artifact_id
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage test data"
ON public.artifact_test_data
FOR ALL
USING (EXISTS (
  SELECT 1 FROM artifacts a
  JOIN domains d ON d.id = a.domain_id
  WHERE a.id = artifact_test_data.artifact_id
  AND is_account_member(auth.uid(), d.account_id)
));

-- Trigger for updated_at
CREATE TRIGGER update_artifact_test_data_updated_at
BEFORE UPDATE ON public.artifact_test_data
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();