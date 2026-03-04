-- Allow super admins to view all profiles
CREATE POLICY "Super admins can view all profiles"
  ON public.profiles
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Allow account members to view profiles of users in same accounts
CREATE POLICY "Account members can view co-member profiles"
  ON public.profiles
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM account_members am1
      JOIN account_members am2 ON am1.account_id = am2.account_id
      WHERE am1.user_id = auth.uid()
        AND am2.user_id = profiles.user_id
    )
  );