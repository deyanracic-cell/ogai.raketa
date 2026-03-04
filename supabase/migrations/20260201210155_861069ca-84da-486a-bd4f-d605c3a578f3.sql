-- Add tools_description column to artifacts table for MCP tools description
ALTER TABLE public.artifacts
ADD COLUMN tools_description text;