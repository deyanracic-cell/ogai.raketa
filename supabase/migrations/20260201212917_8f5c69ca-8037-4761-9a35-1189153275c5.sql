-- Add description column to domains table
ALTER TABLE public.domains 
ADD COLUMN description text;