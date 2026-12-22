-- Rollback for Phase 1C (migrations 0020_phase1c_catalog_lock_and_ai_user_limits and
-- 0021_phase1c_tighten_grants_and_catalog_policy_speed).
-- Run as ONE new migration, and at the same time restore the app code and the server
-- functions to commit 62cf9d6 (match-jobs, match-jobs-all-users, chat-leslie,
-- generate-cover-letter, polish-cv-text, extract-preferences, interpret-correction).
-- No job offer, saved match, saved job or user row is removed by this script.
-- Daily unlock records and per-user AI counters are dropped with their tables.

-- 1) Chat history: put back the job cards stored before Phase 1C
UPDATE public.leslie_chat_history h
   SET metadata = b.metadata
  FROM public.leslie_chat_metadata_backup_1c b
 WHERE b.id = h.id;

-- 2) Catalogue readable by signed-in users again
CREATE POLICY "Authenticated can view public jobs" ON public.public_jobs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage public jobs" ON public.public_jobs;
CREATE POLICY "Admins manage public jobs" ON public.public_jobs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "Service role manages public jobs" ON public.public_jobs;
CREATE POLICY "Service role manages public jobs" ON public.public_jobs FOR ALL TO public
  USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- 3) Stored matches readable and writable by their owner again
REVOKE SELECT (id, user_id, preset_id, is_active, score, created_at, scored_at, category, is_seasonal)
  ON public.cached_matches FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.cached_matches TO authenticated;
CREATE POLICY "Users insert own cached matches" ON public.cached_matches FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own cached matches" ON public.cached_matches FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4) Access counter back to the column-based version
CREATE OR REPLACE FUNCTION public.get_my_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.record_daily_job_view() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;
COMMENT ON FUNCTION public.record_daily_job_view() IS NULL;

-- 5) Remove the Phase 1C server paths, ledgers and limits
DROP FUNCTION IF EXISTS public.get_my_matches(uuid, integer, integer);
DROP FUNCTION IF EXISTS public.get_job_cards(uuid[]);
DROP FUNCTION IF EXISTS public.unlock_employer_job(uuid);
DROP FUNCTION IF EXISTS public.unlock_job(uuid);
DROP FUNCTION IF EXISTS public.job_cards_for(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.job_detail(public.public_jobs, boolean);
DROP FUNCTION IF EXISTS public.job_preview(public.public_jobs);
DROP FUNCTION IF EXISTS public.ai_user_end(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.ai_user_begin(uuid, text);
DROP FUNCTION IF EXISTS public.job_full_access(uuid);
DROP TABLE IF EXISTS public.job_unlocks;
DROP TABLE IF EXISTS public.ai_user_usage;
DROP TABLE IF EXISTS public.app_limits;
DROP FUNCTION IF EXISTS public.app_today();

-- 6) Only after step 1 has been checked:
-- DROP TABLE IF EXISTS public.leslie_chat_metadata_backup_1c;
