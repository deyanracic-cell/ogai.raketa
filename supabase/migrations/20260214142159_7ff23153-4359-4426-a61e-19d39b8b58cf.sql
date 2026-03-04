-- Restrict get_user_emails to admin users only
CREATE OR REPLACE FUNCTION public.get_user_emails()
 RETURNS TABLE(user_id uuid, email text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, email::text FROM auth.users
  WHERE has_role(auth.uid(), 'admin'::app_role);
$function$;