-- Create prompts table for template prompts
CREATE TABLE public.prompts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.prompts ENABLE ROW LEVEL SECURITY;

-- Prompts are readable by all authenticated users
CREATE POLICY "Authenticated users can view prompts"
ON public.prompts
FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Only admins can manage prompts
CREATE POLICY "Admins can manage prompts"
ON public.prompts
FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Add prompt_id to agents to link to default template
ALTER TABLE public.agents
ADD COLUMN prompt_id UUID REFERENCES public.prompts(id) ON DELETE SET NULL;

-- Create trigger for updated_at
CREATE TRIGGER update_prompts_updated_at
BEFORE UPDATE ON public.prompts
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Clear existing system_prompts in agents (they will use templates)
UPDATE public.agents SET system_prompt = NULL;