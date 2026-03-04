
-- 1. Enum for partner profile status
CREATE TYPE public.partner_status AS ENUM ('pending_profile', 'active');

-- 2. Enum for domain publication status
CREATE TYPE public.domain_status AS ENUM ('draft', 'published');

-- 3. Add is_partner flag and partner_status to accounts
ALTER TABLE public.accounts
  ADD COLUMN is_partner boolean NOT NULL DEFAULT false,
  ADD COLUMN partner_status public.partner_status NULL;

-- 4. Add status to domains (default draft)
ALTER TABLE public.domains
  ADD COLUMN status public.domain_status NOT NULL DEFAULT 'draft';

-- 5. Partner profiles table
CREATE TABLE public.partner_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  legal_name text NOT NULL,
  inn text NOT NULL,
  description text,
  referral_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.partner_profiles ENABLE ROW LEVEL SECURITY;

-- Partner profile policies
CREATE POLICY "Account owner can manage partner profile"
  ON public.partner_profiles FOR ALL
  USING (EXISTS (
    SELECT 1 FROM accounts a
    WHERE a.id = partner_profiles.account_id
      AND is_account_member(auth.uid(), a.id)
  ));

CREATE POLICY "Super admins can manage all partner profiles"
  ON public.partner_profiles FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 6. Account domain subscriptions (links regular accounts to partner domains)
CREATE TABLE public.account_domain_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  domain_id uuid NOT NULL REFERENCES public.domains(id) ON DELETE CASCADE,
  partner_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, domain_id)
);

ALTER TABLE public.account_domain_subscriptions ENABLE ROW LEVEL SECURITY;

-- Subscription policies
CREATE POLICY "Account members can view own subscriptions"
  ON public.account_domain_subscriptions FOR SELECT
  USING (is_account_member(auth.uid(), account_id));

CREATE POLICY "Account members can manage own subscriptions"
  ON public.account_domain_subscriptions FOR ALL
  USING (is_account_member(auth.uid(), account_id));

CREATE POLICY "Partner can view subscriptions to their domains"
  ON public.account_domain_subscriptions FOR SELECT
  USING (is_account_member(auth.uid(), partner_account_id));

CREATE POLICY "Super admins can manage all subscriptions"
  ON public.account_domain_subscriptions FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role));

-- 7. Trigger for updated_at on partner_profiles
CREATE TRIGGER update_partner_profiles_updated_at
  BEFORE UPDATE ON public.partner_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
