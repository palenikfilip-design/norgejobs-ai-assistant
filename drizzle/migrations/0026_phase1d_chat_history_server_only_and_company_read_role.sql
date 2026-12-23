DROP POLICY IF EXISTS "Users insert own leslie chat" ON public.leslie_chat_history;
REVOKE INSERT, UPDATE ON public.leslie_chat_history FROM authenticated, anon;
DROP POLICY IF EXISTS "Users insert own conversations" ON public.leslie_conversations;
REVOKE INSERT, UPDATE ON public.leslie_conversations FROM authenticated, anon;
GRANT UPDATE (deleted_at) ON public.leslie_conversations TO authenticated;
ALTER POLICY "Users update own conversations" ON public.leslie_conversations
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER POLICY "Owner reads own company" ON public.companies
  USING ((auth.uid() = user_id AND public.has_role(auth.uid(), 'employer')) OR public.has_role(auth.uid(), 'admin'));