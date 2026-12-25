-- Pin employer-created dates and filter inactive catalog records on every reader.
CREATE OR REPLACE FUNCTION public.protect_company_trust_level()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_privileged_writer() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.created_at := transaction_timestamp();
      NEW.trust_level := 'new'; NEW.approved_at := NULL; NEW.rejection_note := NULL; NEW.approved_jobs_count := 0;
      IF NEW.status = 'suspended' THEN NEW.status := 'draft'; END IF;
    ELSE
      NEW.created_at := OLD.created_at;
      NEW.trust_level := OLD.trust_level;
      NEW.approved_at := OLD.approved_at;
      NEW.rejection_note := OLD.rejection_note;
      NEW.approved_jobs_count := OLD.approved_jobs_count;
      IF OLD.status = 'suspended' OR NEW.status = 'suspended' THEN NEW.status := OLD.status; END IF;
      IF NEW.status = 'active' AND OLD.status <> 'active' THEN NEW.rejection_note := NULL; END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.job_cards_for(_uid uuid, _ids uuid[])
 RETURNS TABLE(job_id uuid, card jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
       WHERE j.is_active AND j.id = ANY (_ids)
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
   WHERE j.is_active AND j.id = ANY (_ids);
END $function$;

CREATE OR REPLACE FUNCTION public.unlock_job(p_job_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _j public.public_jobs; _today date := public.app_today();
        _full boolean; _already boolean; _used integer; _limit integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  -- one unlock decision at a time per user: parallel requests cannot pass the limit together
  PERFORM pg_advisory_xact_lock(hashtextextended('job_unlock:' || _uid::text, 0));
  SELECT * INTO _j FROM public.public_jobs WHERE id = p_job_id AND is_active;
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
END $function$;

CREATE OR REPLACE FUNCTION public.get_my_matches(p_preset_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _full boolean; _ids uuid[]; _cards jsonb; _rows jsonb; _total integer; _active integer;
        _lim integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
        _off integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  _full := public.job_full_access(_uid);
  SELECT count(*), count(*) FILTER (WHERE c.is_active) INTO _total, _active
    FROM public.cached_matches c WHERE c.user_id = _uid
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active) AND (p_preset_id IS NULL OR c.preset_id = p_preset_id);

  SELECT array_agg(j.id) FILTER (WHERE j.id IS NOT NULL) INTO _ids
    FROM (SELECT c.job_url FROM public.cached_matches c
           WHERE c.user_id = _uid
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active) AND c.is_active AND (p_preset_id IS NULL OR c.preset_id = p_preset_id)
           ORDER BY c.score DESC, c.id LIMIT _lim OFFSET _off) p
    LEFT JOIN public.public_jobs j ON j.url = p.job_url AND j.is_active;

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
           WHERE c.user_id = _uid
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active) AND c.is_active AND (p_preset_id IS NULL OR c.preset_id = p_preset_id)
           ORDER BY c.score DESC, c.id LIMIT _lim OFFSET _off) p
    LEFT JOIN public.public_jobs j ON j.url = p.job_url AND j.is_active) x;

  RETURN jsonb_build_object('matches', _rows, 'total', _total, 'active', _active, 'is_premium', _full);
END $function$;
