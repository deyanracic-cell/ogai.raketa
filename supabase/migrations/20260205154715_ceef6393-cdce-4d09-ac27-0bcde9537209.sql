-- Create project_tools table
CREATE TABLE public.project_tools (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  tool_type TEXT NOT NULL DEFAULT 'mcp',
  config JSONB DEFAULT '{}'::jsonb,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.project_tools ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Account members can view project tools"
ON public.project_tools
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM projects p
  JOIN domains d ON d.id = p.domain_id
  WHERE p.id = project_tools.project_id
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage project tools"
ON public.project_tools
FOR ALL
USING (EXISTS (
  SELECT 1 FROM projects p
  JOIN domains d ON d.id = p.domain_id
  WHERE p.id = project_tools.project_id
  AND is_account_member(auth.uid(), d.account_id)
));

-- Trigger for updated_at
CREATE TRIGGER update_project_tools_updated_at
BEFORE UPDATE ON public.project_tools
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();