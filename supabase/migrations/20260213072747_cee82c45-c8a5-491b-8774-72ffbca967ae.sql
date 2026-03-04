
-- Add rating fields and status to chat_sessions
ALTER TABLE public.chat_sessions 
ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
ADD COLUMN IF NOT EXISTS rating integer,
ADD COLUMN IF NOT EXISTS rating_comment text;

-- Add constraint for rating range
CREATE OR REPLACE FUNCTION public.validate_chat_session_rating()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.rating IS NOT NULL AND (NEW.rating < 1 OR NEW.rating > 5) THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER validate_chat_session_rating_trigger
BEFORE INSERT OR UPDATE ON public.chat_sessions
FOR EACH ROW
EXECUTE FUNCTION public.validate_chat_session_rating();
