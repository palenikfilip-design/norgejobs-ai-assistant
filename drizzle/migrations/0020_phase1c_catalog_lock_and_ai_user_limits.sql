-- ===== helpers =====
CREATE OR REPLACE FUNCTION public.app_today() RETURNS date
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT (now() AT TIME ZONE 'Europe/Prague')::date $$;

CREATE OR REPLACE FUNCTION public.job_full_access(_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.user_is_premium(_uid)
      OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _uid AND r.role = 'admin');
$$;

-- ===== configurable limits =====
CREATE TABLE public.app_limits (
  key text PRIMARY KEY,
  value integer NOT NULL CHECK (value >= 0),
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.app_limits TO authenticated;
GRANT ALL ON public.app_limits TO service_role;
ALTER TABLE public.app_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read limits" ON public.app_limits FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins update limits" ON public.app_limits FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
INSERT INTO public.app_limits (key, value, description) VALUES
  ('premium.daily_job_details', 400, 'Premium: max distinct full job details per day (anti-scraping)'),
  ('ai.inflight_seconds', 90, 'How long one AI request blocks another of the same kind for the same user'),
  ('ai.free.chat.daily', 15, 'PROPOSAL: Leslie chat messages per day, Free'),
  ('ai.premium.chat.daily', 80, 'PROPOSAL: Leslie chat messages per day, Premium'),
  ('ai.free.match.daily', 2, 'PROPOSAL: matching runs per day, Free (1 run = up to 50 AI calls)'),
  ('ai.premium.match.daily', 10, 'PROPOSAL: matching runs per day, Premium'),
  ('ai.free.cover_letter.daily', 2, 'PROPOSAL: cover letters per day, Free (monthly limit of 3 still applies)'),
  ('ai.premium.cover_letter.daily', 10, 'PROPOSAL: cover letters per day, Premium'),
  ('ai.free.cv_polish.daily', 5, 'PROPOSAL: CV text polish per day, Free'),
  ('ai.premium.cv_polish.daily', 30, 'PROPOSAL: CV text polish per day, Premium'),
  ('ai.free.preferences.daily', 10, 'PROPOSAL: preference extraction/correction per day, Free'),
  ('ai.premium.preferences.daily', 40, 'PROPOSAL: preference extraction/correction per day, Premium');

-- ===== daily unlock ledger =====
CREATE TABLE public.job_unlocks (
  user_id uuid NOT NULL,
  job_id uuid NOT NULL REFERENCES public.public_jobs(id) ON DELETE CASCADE,
  unlock_date date NOT NULL DEFAULT public.app_today(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, unlock_date, job_id)
);
CREATE INDEX job_unlocks_job_id_idx ON public.job_unlocks (job_id);
GRANT SELECT ON public.job_unlocks TO authenticated;
GRANT ALL ON public.job_unlocks TO service_role;
ALTER TABLE public.job_unlocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own unlocks" ON public.job_unlocks FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ===== per-user AI usage =====
CREATE TABLE public.ai_user_usage (
  user_id uuid NOT NULL,
  usage_date date NOT NULL DEFAULT public.app_today(),
  kind text NOT NULL,
  used integer NOT NULL DEFAULT 0,
  inflight_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_date, kind)
);
GRANT SELECT ON public.ai_user_usage TO authenticated;
GRANT ALL ON public.ai_user_usage TO service_role;
ALTER TABLE public.ai_user_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own AI usage" ON public.ai_user_usage FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.ai_user_begin(_user uuid, _kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _tier text; _limit integer; _lease integer; _row public.ai_user_usage; _today date := public.app_today();
BEGIN
  IF _user IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'unknown_user'); END IF;
  _tier := CASE WHEN public.job_full_access(_user) THEN 'premium' ELSE 'free' END;
  SELECT value INTO _limit FROM public.app_limits WHERE key = format('ai.%s.%s.daily', _tier, _kind);
  IF _limit IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'unknown_kind'); END IF;
  SELECT COALESCE((SELECT value FROM public.app_limits WHERE key = 'ai.inflight_seconds'), 90) INTO _lease;
  INSERT INTO public.ai_user_usage (user_id, usage_date, kind) VALUES (_user, _today, _kind) ON CONFLICT DO NOTHING;
  SELECT * INTO _row FROM public.ai_user_usage WHERE user_id = _user AND usage_date = _today AND kind = _kind FOR UPDATE;
  IF _row.inflight_until IS NOT NULL AND _row.inflight_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'busy', 'tier', _tier,
      'retry_after', ceil(extract(epoch FROM _row.inflight_until - now()))::integer);
  END IF;
  IF _row.used >= _limit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'limit', 'used', _row.used, 'limit', _limit, 'tier', _tier);
  END IF;
  UPDATE public.ai_user_usage SET used = used + 1, inflight_until = now() + make_interval(secs => _lease), updated_at = now()
   WHERE user_id = _user AND usage_date = _today AND kind = _kind;
  RETURN jsonb_build_object('ok', true, 'used', _row.used + 1, 'limit', _limit, 'tier', _tier);
END $$;

CREATE OR REPLACE FUNCTION public.ai_user_end(_user uuid, _kind text, _refund boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.ai_user_usage
     SET inflight_until = NULL,
         used = GREATEST(used - CASE WHEN _refund THEN 1 ELSE 0 END, 0),
         updated_at = now()
   WHERE user_id = _user AND kind = _kind AND inflight_until IS NOT NULL;
$$;

-- ===== what a locked / unlocked card may contain =====
CREATE OR REPLACE FUNCTION public.job_preview(j public.public_jobs) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'job_id', j.id, 'title', j.title, 'title_cs', j.title_cs,
    'country', j.country,
    'region', COALESCE(NULLIF(j.region, ''), NULLIF(btrim(split_part(COALESCE(j.location, ''), ',', 1)), '')),
    'salary', j.salary, 'salary_min', j.salary_min, 'salary_max', j.salary_max, 'currency', j.currency,
    'salary_normalized_eur', j.salary_normalized_eur, 'salary_estimated_eur', j.salary_estimated_eur,
    'salary_is_estimated', j.salary_is_estimated,
    'display_category', j.display_category, 'category', j.category, 'job_type', j.job_type,
    'is_seasonal', j.is_seasonal, 'accommodation', j.accommodation,
    'beginner_friendly', j.beginner_friendly, 'english_ok', j.english_ok,
    'starts_immediately', j.starts_immediately, 'season_kind', j.season_kind, 'season_years', j.season_years,
    'view_count', j.view_count, 'is_employer', j.source_portal = 'employer', 'is_active', j.is_active);
$$;

CREATE OR REPLACE FUNCTION public.job_detail(j public.public_jobs, _full boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'company', j.company, 'url', j.url, 'source_portal', j.source_portal, 'location', j.location,
    'summary_cs', j.summary_cs, 'benefits', j.benefits, 'company_id', j.company_id)
    || CASE WHEN _full THEN jsonb_build_object(
         'description', j.description,
         'contact_options', COALESCE(j.raw_data -> 'contact_options', '[]'::jsonb)) ELSE '{}'::jsonb END;
$$;

CREATE OR REPLACE FUNCTION public.job_cards_for(_uid uuid, _ids uuid[]) RETURNS TABLE (job_id uuid, card jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE _today date := public.app_today(); _cap integer; _used integer;
BEGIN
  IF _uid IS NULL OR _ids IS NULL OR cardinality(_ids) = 0 THEN RETURN; END IF;
  IF public.job_full_access(_uid) THEN
    SELECT COALESCE((SELECT l.value FROM public.app_limits l WHERE l.key = 'premium.daily_job_details'), 400) INTO _cap;
    SELECT count(*) INTO _used FROM public.job_unlocks u WHERE u.user_id = _uid AND u.unlock_date = _today;
    INSERT INTO public.job_unlocks (user_id, job_id, unlock_date)
    SELECT _uid, x.id, _today FROM (
      SELECT j.id FROM public.public_jobs j
       WHERE j.id = ANY (_ids)
         AND NOT EXISTS (SELECT 1 FROM public.job_unlocks u WHERE u.user_id = _uid AND u.unlock_date = _today AND u.job_id = j.id)
       ORDER BY j.id LIMIT GREATEST(_cap - _used, 0)) x
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN QUERY
  SELECT j.id,
         public.job_preview(j) || CASE WHEN u.job_id IS NOT NULL
           THEN public.job_detail(j, false) || '{"unlocked":true}'::jsonb
           ELSE '{"unlocked":false}'::jsonb END
    FROM public.public_jobs j
    LEFT JOIN public.job_unlocks u ON u.user_id = _uid AND u.unlock_date = _today AND u.job_id = j.id
   WHERE j.id = ANY (_ids);
END $$;

-- ===== access state: counter now comes from the ledger =====
CREATE OR REPLACE FUNCTION public.get_my_access() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _a public.user_access; _used integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  INSERT INTO public.user_access (user_id) VALUES (_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO _a FROM public.user_access WHERE user_id = _uid;
  SELECT count(*) INTO _used FROM public.job_unlocks u WHERE u.user_id = _uid AND u.unlock_date = public.app_today();
  RETURN jsonb_build_object(
    'is_premium', public.job_full_access(_uid),
    'daily_view_limit', _a.daily_view_limit,
    'jobs_viewed_today', _used,
    'last_reset_date', public.app_today(),
    'free_unlocks_available', _a.free_unlocks_available,
    'free_unlocks_used', _a.free_unlocks_used);
END $$;

-- Old anonymous counter: no longer counts anything, kept so older app versions do not fail.
CREATE OR REPLACE FUNCTION public.record_daily_job_view() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ SELECT public.get_my_access() $$;
COMMENT ON FUNCTION public.record_daily_job_view() IS 'DEPRECATED: replaced by unlock_job(job_id)';

CREATE OR REPLACE FUNCTION public.unlock_job(p_job_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _j public.public_jobs; _today date := public.app_today();
        _full boolean; _already boolean; _used integer; _limit integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  -- one unlock decision at a time per user: parallel requests cannot pass the limit together
  PERFORM pg_advisory_xact_lock(hashtextextended('job_unlock:' || _uid::text, 0));
  SELECT * INTO _j FROM public.public_jobs WHERE id = p_job_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  INSERT INTO public.user_access (user_id) VALUES (_uid) ON CONFLICT (user_id) DO NOTHING;
  _full := public.job_full_access(_uid);
  SELECT EXISTS (SELECT 1 FROM public.job_unlocks u WHERE u.user_id = _uid AND u.unlock_date = _today AND u.job_id = p_job_id) INTO _already;
  IF NOT _already THEN
    SELECT count(*) INTO _used FROM public.job_unlocks u WHERE u.user_id = _uid AND u.unlock_date = _today;
    IF _full THEN
      SELECT COALESCE((SELECT value FROM public.app_limits WHERE key = 'premium.daily_job_details'), 400) INTO _limit;
      IF _used >= _limit THEN
        RETURN jsonb_build_object('status', 'rate_limited', 'access', public.get_my_access());
      END IF;
    ELSE
      SELECT daily_view_limit INTO _limit FROM public.user_access WHERE user_id = _uid;
      IF _used >= COALESCE(_limit, 4) THEN
        RETURN jsonb_build_object('status', 'limit_reached', 'access', public.get_my_access());
      END IF;
    END IF;
    INSERT INTO public.job_unlocks (user_id, job_id, unlock_date) VALUES (_uid, p_job_id, _today) ON CONFLICT DO NOTHING;
  END IF;
  RETURN jsonb_build_object('status', 'ok',
    'job', public.job_preview(_j) || public.job_detail(_j, true) || '{"unlocked":true}'::jsonb,
    'access', public.get_my_access());
END $$;

CREATE OR REPLACE FUNCTION public.unlock_employer_job(p_employer_job_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT id INTO _id FROM public.public_jobs
   WHERE source_portal = 'employer' AND external_id = p_employer_job_id::text AND is_active LIMIT 1;
  IF _id IS NULL THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  RETURN public.unlock_job(_id);
END $$;

CREATE OR REPLACE FUNCTION public.get_job_cards(p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF COALESCE(cardinality(p_ids), 0) > 50 THEN RAISE EXCEPTION 'too_many_ids'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(k.card) FROM public.job_cards_for(_uid, p_ids) k), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.get_my_matches(p_preset_id uuid DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _full boolean; _ids uuid[]; _cards jsonb; _rows jsonb; _total integer; _active integer;
        _lim integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
        _off integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  _full := public.job_full_access(_uid);
  SELECT count(*), count(*) FILTER (WHERE c.is_active) INTO _total, _active
    FROM public.cached_matches c WHERE c.user_id = _uid AND (p_preset_id IS NULL OR c.preset_id = p_preset_id);

  SELECT array_agg(j.id) FILTER (WHERE j.id IS NOT NULL) INTO _ids
    FROM (SELECT c.job_url FROM public.cached_matches c
           WHERE c.user_id = _uid AND c.is_active AND (p_preset_id IS NULL OR c.preset_id = p_preset_id)
           ORDER BY c.score DESC, c.id LIMIT _lim OFFSET _off) p
    LEFT JOIN public.public_jobs j ON j.url = p.job_url;

  SELECT COALESCE(jsonb_object_agg(k.job_id::text, k.card), '{}'::jsonb) INTO _cards
    FROM public.job_cards_for(_uid, COALESCE(_ids, '{}'::uuid[])) k;

  SELECT COALESCE(jsonb_agg(x.m ORDER BY x.score DESC, x.id), '[]'::jsonb) INTO _rows FROM (
    SELECT p.score, p.id,
      jsonb_build_object('match_id', p.id, 'score', p.score, 'reasons', p.reasons, 'dimensions', p.score_dimensions,
        'warnings', p.warnings, 'company_signal', p.company_signal, 'created_at', p.created_at,
        'category', p.category, 'is_seasonal', p.is_seasonal)
      || COALESCE(_cards -> (j.id::text),
           jsonb_build_object('job_id', NULL, 'title', p.job_title, 'country', p.job_country,
             'region', NULLIF(btrim(split_part(COALESCE(p.job_location, ''), ',', 1)), ''),
             'salary', p.job_salary, 'unavailable', true, 'unlocked', _full)
           || CASE WHEN _full THEN jsonb_build_object('url', p.job_url, 'source_portal', p.source_portal, 'location', p.job_location)
                   ELSE '{}'::jsonb END) AS m
    FROM (SELECT c.* FROM public.cached_matches c
           WHERE c.user_id = _uid AND c.is_active AND (p_preset_id IS NULL OR c.preset_id = p_preset_id)
           ORDER BY c.score DESC, c.id LIMIT _lim OFFSET _off) p
    LEFT JOIN public.public_jobs j ON j.url = p.job_url) x;

  RETURN jsonb_build_object('matches', _rows, 'total', _total, 'active', _active, 'is_premium', _full);
END $$;

-- ===== who may call what =====
REVOKE ALL ON FUNCTION public.job_full_access(uuid), public.ai_user_begin(uuid, text), public.ai_user_end(uuid, text, boolean),
  public.job_preview(public.public_jobs), public.job_detail(public.public_jobs, boolean), public.job_cards_for(uuid, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.job_full_access(uuid), public.ai_user_begin(uuid, text), public.ai_user_end(uuid, text, boolean),
  public.job_preview(public.public_jobs), public.job_detail(public.public_jobs, boolean), public.job_cards_for(uuid, uuid[])
  TO service_role;
REVOKE ALL ON FUNCTION public.unlock_job(uuid), public.unlock_employer_job(uuid), public.get_job_cards(uuid[]),
  public.get_my_matches(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unlock_job(uuid), public.unlock_employer_job(uuid), public.get_job_cards(uuid[]),
  public.get_my_matches(uuid, integer, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.app_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_today() TO authenticated, service_role;

-- ===== close the direct paths =====
DROP POLICY IF EXISTS "Authenticated can view public jobs" ON public.public_jobs;

REVOKE ALL ON public.cached_matches FROM anon;
REVOKE SELECT, INSERT, UPDATE ON public.cached_matches FROM authenticated;
GRANT SELECT (id, user_id, preset_id, is_active, score, created_at, scored_at, category, is_seasonal)
  ON public.cached_matches TO authenticated;
DROP POLICY IF EXISTS "Users insert own cached matches" ON public.cached_matches;
DROP POLICY IF EXISTS "Users update own cached matches" ON public.cached_matches;

-- ===== backup for the chat-history clean-up (no user access) =====
CREATE TABLE public.leslie_chat_metadata_backup_1c (
  id uuid PRIMARY KEY,
  metadata jsonb NOT NULL,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.leslie_chat_metadata_backup_1c TO service_role;
ALTER TABLE public.leslie_chat_metadata_backup_1c ENABLE ROW LEVEL SECURITY;