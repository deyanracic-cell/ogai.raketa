-- Create model_pricing table for per-model token pricing
CREATE TABLE public.model_pricing (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  model_id text NOT NULL UNIQUE,
  display_name text NOT NULL,
  input_price_per_million numeric NOT NULL DEFAULT 0,
  output_price_per_million numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.model_pricing ENABLE ROW LEVEL SECURITY;

-- Everyone can read pricing
CREATE POLICY "Authenticated users can view pricing"
ON public.model_pricing
FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Only admins can manage pricing
CREATE POLICY "Admins can manage pricing"
ON public.model_pricing
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_model_pricing_updated_at
BEFORE UPDATE ON public.model_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Seed with current Lovable AI models (approximate public pricing)
INSERT INTO public.model_pricing (model_id, display_name, input_price_per_million, output_price_per_million) VALUES
('google/gemini-2.5-pro', 'Gemini 2.5 Pro', 1.25, 10.00),
('google/gemini-3-pro-preview', 'Gemini 3 Pro Preview', 1.25, 10.00),
('google/gemini-3-flash-preview', 'Gemini 3 Flash Preview', 0.15, 0.60),
('google/gemini-2.5-flash', 'Gemini 2.5 Flash', 0.15, 0.60),
('google/gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite', 0.075, 0.30),
('google/gemini-3-pro-image-preview', 'Gemini 3 Pro Image', 1.25, 10.00),
('openai/gpt-5', 'GPT-5', 10.00, 30.00),
('openai/gpt-5-mini', 'GPT-5 Mini', 1.50, 6.00),
('openai/gpt-5-nano', 'GPT-5 Nano', 0.50, 2.00),
('openai/gpt-5.2', 'GPT-5.2', 12.00, 36.00);

-- Also allow admins to view ai_request_logs for all users (for billing dashboard)
CREATE POLICY "Admins can view all logs"
ON public.ai_request_logs
FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));