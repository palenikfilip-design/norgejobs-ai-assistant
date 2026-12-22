-- Rollback for the Phase 1 security migration (22 Dec 2026).
-- Run only if the security changes must be undone. It restores the previous
-- access rules and privileges; it does not touch any user data or job offers.
-- Scheduled jobs keep reading their secret from the vault (the old inline
-- tokens are intentionally not restored).

-- 1. user_access: give signed-in users direct write access back
GRANT INSERT, UPDATE ON public.user_access TO authenticated;
CREATE POLICY "Users can insert own access" ON public.user_access
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- 2. Premium-only saving rules back to "own rows"
ALTER POLICY "Users insert own prefs" ON public.job_preferences WITH CHECK (auth.uid() = user_id);
ALTER POLICY "Users insert own snapshots" ON public.job_snapshots WITH CHECK (auth.uid() = user_id);

-- 3. Internal tables readable by every signed-in user again
CREATE POLICY "Authenticated can view employer sources" ON public.employer_sources FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can view job sources" ON public.job_sources FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can view portals catalog" ON public.job_portals_catalog FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can view ingest logs" ON public.ingest_logs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins view ingest logs" ON public.ingest_logs;

-- 4. Internal functions callable by everyone again
GRANT EXECUTE ON FUNCTION
  public.ai_budget_increment(numeric), public.ai_budget_remaining_today(),
  public.companies_after_suspend(), public.companies_before_delete(),
  public.employer_jobs_after_delete(), public.employer_jobs_before_write(),
  public.employer_jobs_sync_contact_options(), public.get_public_jobs_count(),
  public.handle_new_user(), public.handle_new_user_access(),
  public.has_active_subscription(uuid, text), public.is_privileged_writer(),
  public.job_applications_before_insert(), public.job_reports_after_insert(),
  public.job_reports_before_insert(), public.log_archiles_autonomy_change(),
  public.protect_company_trust_level(), public.touch_leslie_conversation(),
  public.has_role(uuid, public.app_role), public.owns_company(uuid)
TO PUBLIC, anon, authenticated;

-- 5. Remove the new server-side access functions
DROP FUNCTION IF EXISTS public.get_my_access();
DROP FUNCTION IF EXISTS public.record_daily_job_view();
DROP FUNCTION IF EXISTS public.use_free_unlock();
DROP FUNCTION IF EXISTS public.my_premium();
DROP FUNCTION IF EXISTS public.user_is_premium(uuid);
