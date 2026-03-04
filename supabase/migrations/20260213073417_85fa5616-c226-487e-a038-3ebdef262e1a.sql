
-- Remove delete policy from chat_sessions to prevent deletion of dialogs
DROP POLICY IF EXISTS "Users can delete own chat sessions" ON public.chat_sessions;
