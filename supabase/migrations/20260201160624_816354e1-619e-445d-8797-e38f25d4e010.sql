-- Create table for AI request logs with token billing
CREATE TABLE public.ai_request_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  session_id UUID REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  step_id UUID REFERENCES public.steps(id) ON DELETE SET NULL,
  
  -- Request details
  model TEXT NOT NULL DEFAULT 'google/gemini-3-flash-preview',
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER GENERATED ALWAYS AS (input_tokens + output_tokens) STORED,
  
  -- Cost tracking (in credits/cents)
  cost_credits NUMERIC(10, 6) NOT NULL DEFAULT 0,
  
  -- Timing
  response_time_ms INTEGER,
  
  -- Status
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'error', 'rate_limited')),
  error_message TEXT,
  
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.ai_request_logs ENABLE ROW LEVEL SECURITY;

-- Users can view their own logs
CREATE POLICY "Users can view own logs" 
ON public.ai_request_logs 
FOR SELECT 
USING (auth.uid() = user_id);

-- System can insert logs (via service role in edge function)
CREATE POLICY "Service can insert logs" 
ON public.ai_request_logs 
FOR INSERT 
WITH CHECK (true);

-- Create index for billing queries
CREATE INDEX idx_ai_logs_user_created ON public.ai_request_logs(user_id, created_at);
CREATE INDEX idx_ai_logs_session ON public.ai_request_logs(session_id);

-- Add realtime for logs
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_request_logs;