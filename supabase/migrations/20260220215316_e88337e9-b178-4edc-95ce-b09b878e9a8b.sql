
CREATE OR REPLACE FUNCTION public.get_project_member_emails(_project_id uuid)
RETURNS TABLE (user_id uuid, email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT au.id AS user_id, au.email::text
  FROM auth.users au
  INNER JOIN project_members pm ON pm.user_id = au.id
  WHERE pm.project_id = _project_id
    AND (
      -- caller is a member of this project
      EXISTS (
        SELECT 1 FROM project_members pm2
        WHERE pm2.project_id = _project_id AND pm2.user_id = auth.uid()
      )
      -- or caller is an admin of the parent account
      OR EXISTS (
        SELECT 1 FROM account_members am
        INNER JOIN domains d ON d.account_id = am.account_id
        INNER JOIN projects p ON p.domain_id = d.id
        WHERE p.id = _project_id AND am.user_id = auth.uid() AND am.role = 'admin'
      )
      -- or caller is a global admin
      OR public.has_role(auth.uid(), 'admin')
    )
$$;
