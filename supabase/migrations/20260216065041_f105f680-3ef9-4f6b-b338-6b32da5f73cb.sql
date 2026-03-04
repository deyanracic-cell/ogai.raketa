
-- Table for pending invitations (unregistered users)
CREATE TABLE public.pending_invites (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'viewer',
  invited_by uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Unique constraint: one pending invite per email per project
ALTER TABLE public.pending_invites ADD CONSTRAINT pending_invites_project_email_unique UNIQUE (project_id, email);

-- Enable RLS
ALTER TABLE public.pending_invites ENABLE ROW LEVEL SECURITY;

-- Account admins can manage pending invites
CREATE POLICY "Account admins can manage pending invites"
ON public.pending_invites
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM projects p
    JOIN domains d ON d.id = p.domain_id
    JOIN account_members am ON am.account_id = d.account_id AND am.user_id = auth.uid()
    WHERE p.id = pending_invites.project_id AND am.role = 'admin'
  )
);

-- Super admins can manage all
CREATE POLICY "Super admins can manage all pending invites"
ON public.pending_invites
FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));

-- Account members can view pending invites for their projects
CREATE POLICY "Account members can view pending invites"
ON public.pending_invites
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM projects p
    JOIN domains d ON d.id = p.domain_id
    WHERE p.id = pending_invites.project_id AND is_account_member(auth.uid(), d.account_id)
  )
);
