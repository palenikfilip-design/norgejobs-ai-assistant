-- Rollback for Phase 1B (migrations 0018 and 0019). Run only to undo Phase 1B.

-- 0018: Premium only for active/trialing subscriptions (cancelled lost Premium at once).
CREATE OR REPLACE FUNCTION public.user_is_premium(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = _user_id
      AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now())
      AND (s.environment = 'live' OR public.has_role(_user_id, 'admin'))
  );
$$;
GRANT EXECUTE ON FUNCTION public.employer_jobs_set_closed_at() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_job_country() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_jobs_set_quick_facts() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_updated_at() TO anon, authenticated;

-- 0019: role lookup without the caller check; saved-job edits without Premium.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;
DROP POLICY IF EXISTS "Users update own prefs" ON public.job_preferences;
CREATE POLICY "Users update own prefs" ON public.job_preferences FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users update own snapshots" ON public.job_snapshots;
CREATE POLICY "Users update own snapshots" ON public.job_snapshots FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
