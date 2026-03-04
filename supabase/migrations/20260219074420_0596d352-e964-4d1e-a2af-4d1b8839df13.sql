
ALTER TABLE public.steps ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- Initialise sort_order from position_y for existing rows
-- position_y = 56 + sortIdx * 74 + 16 = 72 + sortIdx * 74
UPDATE public.steps
SET sort_order = GREATEST(0, ROUND((position_y - 72.0) / 74.0)::integer)
WHERE stage_id IS NOT NULL;
