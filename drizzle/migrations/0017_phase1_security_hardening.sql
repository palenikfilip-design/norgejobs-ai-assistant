-- 1. Premium: single source of truth = valid subscription
CREATE OR REPLACE FUNCTION public.user_is_premium(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = _user_id
      AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now())
      AND (s.environment = 'live' OR public.has_role(_user_id, 'admin'))
  );
$$;
REVOKE ALL ON FUNCTION public.user_is_premium(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_is_premium(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.my_premium()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.user_is_premium(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.my_premium() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_premium() TO authenticated, service_role;

-- 2. Limits and counters are written only by the server
CREATE OR REPLACE FUNCTION public.get_my_access()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _a public.user_access;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  INSERT INTO public.user_access (user_id) VALUES (_uid) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.user_access SET jobs_viewed_today = 0, last_reset_date = current_date
   WHERE user_id = _uid AND last_reset_date < current_date;
  SELECT * INTO _a FROM public.user_access WHERE user_id = _uid;
  RETURN jsonb_build_object(
    'is_premium', public.user_is_premium(_uid),
    'daily_view_limit', _a.daily_view_limit,
    'jobs_viewed_today', _a.jobs_viewed_today,
    'last_reset_date', _a.last_reset_date,
    'free_unlocks_available', _a.free_unlocks_available,
    'free_unlocks_used', _a.free_unlocks_used);
END $$;

CREATE OR REPLACE FUNCTION public.record_daily_job_view()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _state jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  _state := public.get_my_access();
  IF NOT (_state->>'is_premium')::boolean THEN
    UPDATE public.user_access SET jobs_viewed_today = jobs_viewed_today + 1
     WHERE user_id = _uid AND jobs_viewed_today < daily_view_limit;
    _state := public.get_my_access();
  END IF;
  RETURN _state;
END $$;

CREATE OR REPLACE FUNCTION public.use_free_unlock()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _n integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  PERFORM public.get_my_access();
  UPDATE public.user_access
     SET free_unlocks_available = free_unlocks_available - 1,
         free_unlocks_used = free_unlocks_used + 1,
         daily_view_limit = daily_view_limit + 1
   WHERE user_id = _uid AND free_unlocks_available > 0;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN public.get_my_access() || jsonb_build_object('unlocked', _n > 0);
END $$;

REVOKE ALL ON FUNCTION public.get_my_access(), public.record_daily_job_view(), public.use_free_unlock() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_access(), public.record_daily_job_view(), public.use_free_unlock() TO authenticated, service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_access FROM anon, authenticated;
GRANT UPDATE (profile_nudge_dismissed_at) ON public.user_access TO authenticated;
DROP POLICY IF EXISTS "Users can insert own access" ON public.user_access;

-- 3. Premium-only saving is enforced in the database, not only in the app
ALTER POLICY "Users insert own prefs" ON public.job_preferences
  WITH CHECK ((select auth.uid()) = user_id AND (select public.my_premium()));
ALTER POLICY "Users insert own snapshots" ON public.job_snapshots
  WITH CHECK ((select auth.uid()) = user_id AND (select public.my_premium()));

-- 4. Internal tables: administrators only
DROP POLICY IF EXISTS "Authenticated can view employer sources" ON public.employer_sources;
DROP POLICY IF EXISTS "Authenticated can view job sources" ON public.job_sources;
DROP POLICY IF EXISTS "Authenticated can view portals catalog" ON public.job_portals_catalog;
DROP POLICY IF EXISTS "Authenticated can view ingest logs" ON public.ingest_logs;
CREATE POLICY "Admins view ingest logs" ON public.ingest_logs
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));

-- 5. Internal functions are not callable from outside
REVOKE ALL ON FUNCTION
  public.ai_budget_increment(numeric), public.ai_budget_remaining_today(),
  public.companies_after_suspend(), public.companies_before_delete(),
  public.employer_jobs_after_delete(), public.employer_jobs_before_write(),
  public.employer_jobs_sync_contact_options(), public.get_public_jobs_count(),
  public.handle_new_user(), public.handle_new_user_access(),
  public.has_active_subscription(uuid, text), public.is_privileged_writer(),
  public.job_applications_before_insert(), public.job_reports_after_insert(),
  public.job_reports_before_insert(), public.log_archiles_autonomy_change(),
  public.protect_company_trust_level(), public.touch_leslie_conversation()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.ai_budget_increment(numeric), public.ai_budget_remaining_today(),
  public.get_public_jobs_count(), public.has_active_subscription(uuid, text)
TO service_role;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role), public.owns_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.owns_company(uuid) TO authenticated, service_role;