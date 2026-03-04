-- RPC to get emails for a list of user IDs
-- Accessible to super admins and account members who share an account with the target users
CREATE OR REPLACE FUNCTION public.get_emails_by_user_ids(_user_ids uuid[])
  RETURNS TABLE(user_id uuid, email text)
  LANGUAGE sql
  STABLE SECURITY DEFINER
  SET search_path TO 'public'
AS $$
  SELECT au.id AS user_id, au.email::text
  FROM auth.users au
  WHERE au.id = ANY(_user_ids)
    AND (
      -- Super admin
      has_role(auth.uid(), 'admin'::app_role)
      -- Or shares an account with the target user
      OR EXISTS (
        SELECT 1 FROM account_members am1
        JOIN account_members am2 ON am1.account_id = am2.account_id
        WHERE am1.user_id = auth.uid() AND am2.user_id = au.id
      )
    );
$$;