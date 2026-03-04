
-- Create user_balances table
CREATE TABLE public.user_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  token_balance integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.user_balances ENABLE ROW LEVEL SECURITY;

-- Users can view their own balance
CREATE POLICY "Users can view own balance"
ON public.user_balances FOR SELECT
USING (auth.uid() = user_id);

-- Users can update own balance (for deductions via edge functions using service role)
CREATE POLICY "Users can view own balance for checks"
ON public.user_balances FOR SELECT
USING (auth.uid() = user_id);

-- Super admins can manage all balances
CREATE POLICY "Super admins can manage all balances"
ON public.user_balances FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Super admins can view all balances
CREATE POLICY "Super admins can view all balances"
ON public.user_balances FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

-- Trigger for updated_at
CREATE TRIGGER update_user_balances_updated_at
BEFORE UPDATE ON public.user_balances
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Update handle_new_user to also create balance record
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_account_id uuid;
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

  RETURN NEW;
END;
$$;

-- Create a function to check and deduct tokens (used by edge functions via service role)
CREATE OR REPLACE FUNCTION public.check_and_deduct_tokens(_user_id uuid, _tokens_needed integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance integer;
BEGIN
  -- Lock the row to prevent race conditions
  SELECT token_balance INTO current_balance
  FROM public.user_balances
  WHERE user_id = _user_id
  FOR UPDATE;

  -- If no balance record, create one with 0
  IF NOT FOUND THEN
    INSERT INTO public.user_balances (user_id, token_balance)
    VALUES (_user_id, 0);
    RETURN false;
  END IF;

  -- Check if enough tokens
  IF current_balance < _tokens_needed THEN
    RETURN false;
  END IF;

  -- Deduct tokens
  UPDATE public.user_balances
  SET token_balance = token_balance - _tokens_needed,
      updated_at = now()
  WHERE user_id = _user_id;

  RETURN true;
END;
$$;

-- Create balance records for existing users who don't have one
INSERT INTO public.user_balances (user_id, token_balance)
SELECT id, 0 FROM auth.users
WHERE id NOT IN (SELECT user_id FROM public.user_balances);
