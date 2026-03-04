
ALTER TABLE public.pending_invites ADD COLUMN email_sent boolean NOT NULL DEFAULT false;
ALTER TABLE public.pending_invites ADD COLUMN email_error text;
