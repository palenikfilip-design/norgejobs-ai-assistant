REVOKE ALL ON public.job_unlocks, public.ai_user_usage, public.app_limits, public.leslie_chat_metadata_backup_1c FROM anon;
REVOKE ALL ON public.job_unlocks, public.ai_user_usage, public.app_limits, public.leslie_chat_metadata_backup_1c FROM authenticated;
GRANT SELECT ON public.job_unlocks, public.ai_user_usage TO authenticated;
GRANT SELECT, UPDATE ON public.app_limits TO authenticated;

DROP POLICY IF EXISTS "Admins manage public jobs" ON public.public_jobs;
CREATE POLICY "Admins manage public jobs" ON public.public_jobs FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS "Service role manages public jobs" ON public.public_jobs;
CREATE POLICY "Service role manages public jobs" ON public.public_jobs FOR ALL TO service_role
  USING (true) WITH CHECK (true);