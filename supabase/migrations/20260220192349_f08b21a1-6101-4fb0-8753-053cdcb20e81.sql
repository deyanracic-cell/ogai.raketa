
-- Function to recalculate is_valid for a step
CREATE OR REPLACE FUNCTION public.recalc_step_is_valid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _step_id uuid;
  _has_output boolean;
BEGIN
  -- Determine which step_id to check
  IF TG_OP = 'DELETE' THEN
    _step_id := OLD.step_id;
  ELSE
    _step_id := NEW.step_id;
  END IF;

  -- Check if step has at least one output artifact
  SELECT EXISTS (
    SELECT 1 FROM step_output_artifacts WHERE step_id = _step_id
  ) INTO _has_output;

  -- Update is_valid
  UPDATE steps SET is_valid = _has_output WHERE id = _step_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- Trigger on step_output_artifacts changes
CREATE TRIGGER trg_recalc_step_valid
AFTER INSERT OR DELETE ON public.step_output_artifacts
FOR EACH ROW
EXECUTE FUNCTION public.recalc_step_is_valid();

-- Also set is_valid = false for newly created steps (they have no outputs yet)
CREATE OR REPLACE FUNCTION public.set_new_step_invalid()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  NEW.is_valid := false;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_new_step_invalid
BEFORE INSERT ON public.steps
FOR EACH ROW
EXECUTE FUNCTION public.set_new_step_invalid();

-- Fix existing data: mark steps without output artifacts as invalid
UPDATE steps SET is_valid = false
WHERE id NOT IN (SELECT DISTINCT step_id FROM step_output_artifacts);
