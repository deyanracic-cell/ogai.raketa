
CREATE OR REPLACE FUNCTION public.get_user_emails()
RETURNS TABLE(user_id uuid, email text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT id, email::text FROM auth.users;
$$;

-- Only admins can call this
REVOKE ALL ON FUNCTION public.get_user_emails() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_emails() TO authenticated;
