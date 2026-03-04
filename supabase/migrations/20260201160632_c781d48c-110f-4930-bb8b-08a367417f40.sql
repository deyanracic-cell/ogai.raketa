-- Fix overly permissive INSERT policy - restrict to authenticated users inserting their own logs
DROP POLICY IF EXISTS "Service can insert logs" ON public.ai_request_logs;

CREATE POLICY "Users can insert own logs" 
ON public.ai_request_logs 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);