-- Add is_published column to projects
ALTER TABLE public.projects ADD COLUMN is_published boolean NOT NULL DEFAULT false;

-- Add RLS policy: subscribers can view published projects from subscribed domains
CREATE POLICY "Subscribers can view published projects from subscribed domains"
ON public.projects
FOR SELECT
USING (
  is_published = true
  AND EXISTS (
    SELECT 1 FROM public.account_domain_subscriptions ads
    WHERE ads.domain_id = projects.domain_id
    AND is_account_member(auth.uid(), ads.account_id)
  )
);