
-- Allow subscribers to read domain ontologies (лупы экспертов) from subscribed partner domains (read-only)
CREATE POLICY "Subscribers can view ontologies from subscribed domains"
ON public.ontologies
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM account_domain_subscriptions ads
    WHERE ads.domain_id = ontologies.domain_id
    AND is_account_member(auth.uid(), ads.account_id)
  )
);
