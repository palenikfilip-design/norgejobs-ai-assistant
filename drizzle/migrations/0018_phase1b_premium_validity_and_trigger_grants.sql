-- Premium follows the paid period: a cancelled subscription keeps Premium until
-- current_period_end, an active/trialing one as before. Sandbox rows count only for admins.
CREATE OR REPLACE FUNCTION public.user_is_premium(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.user_id = _user_id
      AND (
        (s.status IN ('active', 'trialing') AND (s.current_period_end IS NULL OR s.current_period_end > now()))
        OR (s.status = 'canceled' AND s.current_period_end IS NOT NULL AND s.current_period_end > now())
      )
      AND (s.environment = 'live' OR public.has_role(_user_id, 'admin'))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.user_is_premium(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_is_premium(uuid) TO service_role;

-- Trigger-only helpers need no outside callers.
REVOKE EXECUTE ON FUNCTION public.employer_jobs_set_closed_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.normalize_job_country() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.public_jobs_set_quick_facts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at() FROM PUBLIC, anon, authenticated;