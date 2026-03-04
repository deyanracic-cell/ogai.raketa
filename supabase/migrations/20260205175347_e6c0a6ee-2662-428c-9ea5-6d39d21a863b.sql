-- Add unique constraint on prompts.name for upsert operations
ALTER TABLE public.prompts ADD CONSTRAINT prompts_name_unique UNIQUE (name);