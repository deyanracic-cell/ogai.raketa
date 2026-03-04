-- Create domain_tools table for domain-level tools
CREATE TABLE public.domain_tools (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  domain_id uuid NOT NULL REFERENCES public.domains(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  tool_type text NOT NULL DEFAULT 'mcp',
  config jsonb DEFAULT '{}'::jsonb,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.domain_tools ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Account members can view domain tools"
ON public.domain_tools
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM domains d
  WHERE d.id = domain_tools.domain_id 
  AND is_account_member(auth.uid(), d.account_id)
));

CREATE POLICY "Account members can manage domain tools"
ON public.domain_tools
FOR ALL
USING (EXISTS (
  SELECT 1 FROM domains d
  WHERE d.id = domain_tools.domain_id 
  AND is_account_member(auth.uid(), d.account_id)
));

-- Add trigger for updated_at
CREATE TRIGGER update_domain_tools_updated_at
BEFORE UPDATE ON public.domain_tools
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();