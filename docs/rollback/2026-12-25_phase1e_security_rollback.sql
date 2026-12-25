-- Rollback for Phase 1E (migration 0027_phase1e_signup_date_views_ledger, commit d391c95).
-- Use ONLY if Phase 1E itself must be undone. It re-opens the four warnings fixed in 1E.
--
-- IMPORTANT — the homepage redesign (Phase V1, commits 6643cdb and 0f2bf5c) came AFTER 1E.
-- Never go back to an older version of the whole project to undo 1E: that would also remove
-- the new homepage, logo and guide pictures. Undo 1E in these two separate steps instead.
--
-- STEP A — database: run the SQL below as ONE new migration.
--   No user, profile, offer, application or view record is removed. Stored view counts stay.
--
-- STEP B — code: restore ONLY these files to their state before 1E (commit b264a22),
--   then deploy the two server functions match-jobs and chat-leslie:
--     git restore --source=b264a22 -- \
--       src/pages/Admin.tsx src/pages/AdminStats.tsx src/utils/jobViews.ts \
--       supabase/functions/match-jobs/index.ts supabase/functions/chat-leslie/index.ts
--     rm supabase/functions/_shared/countries.ts src/test/countryFilter.test.ts
--   Do NOT restore src/pages/Index.tsx, src/index.css, src/assets, index.html, public/ or the
--   translation files — they hold the homepage work and were not changed by Phase 1E.
--   chat-leslie and match-jobs were not changed after 1E (checked 2026-12-25); if they change
--   later, remove only the country-list checks by hand instead of restoring the whole file.
--   Admin pages then read signup dates from profiles again; because of row-level rules they
--   will show only the administrator's own profile (the state before 1E).
--
-- Order: STEP B first (old pages do not call admin_signup_stats), then STEP A.

-- 1) Profile identity and creation time no longer fixed by the server
DROP TRIGGER IF EXISTS profiles_pin_identity ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_pin_identity();

-- 2) Signup figures function for administrators
DROP FUNCTION IF EXISTS public.admin_signup_stats();

-- 3) Job views: signed-in users may write their own view records again
ALTER TABLE public.job_views ALTER COLUMN view_date SET DEFAULT (now() AT TIME ZONE 'UTC')::date;
GRANT INSERT ON public.job_views TO authenticated;
DROP POLICY IF EXISTS "Users insert own job views" ON public.job_views;
CREATE POLICY "Users insert own job views" ON public.job_views
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- 4) View counting as before 1E (any signed-in user, any link, once per UTC day)
CREATE OR REPLACE FUNCTION public.register_job_view(p_job_url text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_rows integer := 0;
  v_count integer;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    SELECT view_count INTO v_count FROM public.public_jobs WHERE url = p_job_url LIMIT 1;
    RETURN COALESCE(v_count, 0);
  END IF;
  INSERT INTO public.job_views (job_url, user_id)
  VALUES (p_job_url, v_uid)
  ON CONFLICT (job_url, user_id, view_date) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE public.public_jobs SET view_count = view_count + 1 WHERE url = p_job_url
    RETURNING view_count INTO v_count;
  ELSE
    SELECT view_count INTO v_count FROM public.public_jobs WHERE url = p_job_url LIMIT 1;
  END IF;
  RETURN COALESCE(v_count, 0);
END $$;
REVOKE ALL ON FUNCTION public.register_job_view(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_job_view(text) TO authenticated, service_role;
