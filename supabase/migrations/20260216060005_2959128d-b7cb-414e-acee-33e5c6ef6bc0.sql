
-- Function to find a user by exact email match, accessible to any authenticated user
CREATE OR REPLACE FUNCTION public.find_user_by_email(_email text)
RETURNS TABLE(user_id uuid, email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT id, email::text FROM auth.users
  WHERE lower(email::text) = lower(_email)
  LIMIT 1;
$$;
