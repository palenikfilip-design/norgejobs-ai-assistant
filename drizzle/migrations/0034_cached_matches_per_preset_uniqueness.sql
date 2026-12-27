-- One stored result per user, preset and offer (rows without a preset stay one per user and offer).
CREATE UNIQUE INDEX cached_matches_user_preset_url_uidx
  ON public.cached_matches (user_id, preset_id, job_url) NULLS NOT DISTINCT;
DROP INDEX public.cached_matches_user_url_uidx;
CREATE INDEX cached_matches_user_url_idx ON public.cached_matches (user_id, job_url);

CREATE OR REPLACE FUNCTION public.get_my_matches(p_preset_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _full boolean; _ids uuid[]; _cards jsonb; _rows jsonb; _total integer; _active integer;
        _mids uuid[];
        _lim integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
        _off integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  _full := public.job_full_access(_uid);

  -- One row per offer: within a preset that is every row; across presets the
  -- active row with the highest stored score wins. Scores are never blended.
  SELECT COALESCE(array_agg(d.id), '{}'::uuid[]) INTO _mids FROM (
    SELECT DISTINCT ON (c.job_url) c.id
      FROM public.cached_matches c
     WHERE c.user_id = _uid AND (p_preset_id IS NULL OR c.preset_id = p_preset_id)
     ORDER BY c.job_url, c.is_active DESC, c.score DESC, c.id) d;

  SELECT count(*), count(*) FILTER (WHERE c.is_active) INTO _total, _active
    FROM public.cached_matches c WHERE c.user_id = _uid AND c.id = ANY(_mids)
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active);

  SELECT array_agg(j.id) FILTER (WHERE j.id IS NOT NULL) INTO _ids
    FROM (SELECT c.job_url FROM public.cached_matches c
           WHERE c.user_id = _uid AND c.id = ANY(_mids)
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active) AND c.is_active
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
           WHERE c.user_id = _uid AND c.id = ANY(_mids)
             AND NOT EXISTS (SELECT 1 FROM public.public_jobs hidden WHERE hidden.url = c.job_url AND NOT hidden.is_active) AND c.is_active
           ORDER BY c.score DESC, c.id LIMIT _lim OFFSET _off) p
    LEFT JOIN public.public_jobs j ON j.url = p.job_url AND j.is_active) x;

  RETURN jsonb_build_object('matches', _rows, 'total', _total, 'active', _active, 'is_premium', _full);
END $function$;