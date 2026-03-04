-- Add workflow_example field to domains table
ALTER TABLE public.domains 
ADD COLUMN workflow_example TEXT;