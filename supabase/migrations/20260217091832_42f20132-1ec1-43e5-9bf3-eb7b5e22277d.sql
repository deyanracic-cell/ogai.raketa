
-- Allow project members to view chat sessions for steps in their project's workflows
CREATE POLICY "Project members can view project chat sessions"
ON public.chat_sessions
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    WHERE s.id = chat_sessions.step_id
    AND is_project_member(auth.uid(), w.project_id)
  )
);

-- Allow account members to view chat sessions for steps in their domain
CREATE POLICY "Account members can view account chat sessions"
ON public.chat_sessions
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM steps s
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE s.id = chat_sessions.step_id
    AND is_account_member(auth.uid(), d.account_id)
  )
);

-- Allow project members to view chat messages for sessions they can see
CREATE POLICY "Project members can view project chat messages"
ON public.chat_messages
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM chat_sessions cs
    JOIN steps s ON s.id = cs.step_id
    JOIN workflows w ON w.id = s.workflow_id
    WHERE cs.id = chat_messages.session_id
    AND is_project_member(auth.uid(), w.project_id)
  )
);

-- Allow account members to view chat messages for sessions they can see
CREATE POLICY "Account members can view account chat messages"
ON public.chat_messages
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM chat_sessions cs
    JOIN steps s ON s.id = cs.step_id
    JOIN workflows w ON w.id = s.workflow_id
    JOIN projects p ON p.id = w.project_id
    JOIN domains d ON d.id = p.domain_id
    WHERE cs.id = chat_messages.session_id
    AND is_account_member(auth.uid(), d.account_id)
  )
);
