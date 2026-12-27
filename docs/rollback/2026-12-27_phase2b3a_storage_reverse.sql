-- Reverse of drizzle/migrations/0034_cached_matches_per_preset_uniqueness.sql.
-- Apply as a NEW migration; never edit or delete applied migration files.
-- STEP 1 (data, owner approval needed): the old rule allows one stored result per
-- user and offer. If the same offer is stored in several presets, decide which
-- row to keep (e.g. the highest score) and remove the others first; otherwise
-- STEP 2 fails and nothing changes.
--   SELECT user_id, job_url, count(*) FROM public.cached_matches GROUP BY 1,2 HAVING count(*) > 1;
-- STEP 2 (schema):
CREATE UNIQUE INDEX cached_matches_user_url_uidx ON public.cached_matches (user_id, job_url);
DROP INDEX public.cached_matches_user_preset_url_uidx;
DROP INDEX public.cached_matches_user_url_idx;
-- STEP 3: restore public.get_my_matches from
-- drizzle/migrations/0029_protect_company_date_and_active_catalog_readers.sql (CREATE OR REPLACE).
-- STEP 4 (code): git restore --source=f8a928a supabase/functions/match-jobs/index.ts, then redeploy match-jobs.
