
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  new_account_id uuid;
  _invite RECORD;
BEGIN
  -- Create profile
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'display_name');

  -- Create personal account
  INSERT INTO public.accounts (name, owner_id)
  VALUES (
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NEW.id
  )
  RETURNING id INTO new_account_id;

  -- Add user as admin of the account
  INSERT INTO public.account_members (account_id, user_id, role)
  VALUES (new_account_id, NEW.id, 'admin');

  -- Create token balance with 0 tokens
  INSERT INTO public.user_balances (user_id, token_balance)
  VALUES (NEW.id, 0);

  -- Activate pending invites for this email
  FOR _invite IN
    SELECT id, project_id, role FROM public.pending_invites
    WHERE lower(email) = lower(NEW.email::text)
  LOOP
    INSERT INTO public.project_members (project_id, user_id, role)
    VALUES (_invite.project_id, NEW.id, _invite.role)
    ON CONFLICT DO NOTHING;

    DELETE FROM public.pending_invites WHERE id = _invite.id;
  END LOOP;

  RETURN NEW;
END;
$function$;
