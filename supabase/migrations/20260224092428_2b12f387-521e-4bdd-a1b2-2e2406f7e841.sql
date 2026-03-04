CREATE POLICY "Account admins can update account"
ON public.accounts
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.account_members
    WHERE account_members.account_id = accounts.id
      AND account_members.user_id = auth.uid()
      AND account_members.role = 'admin'
  )
);