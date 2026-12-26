CREATE INDEX IF NOT EXISTS public_jobs_active_country_created_id_idx ON public.public_jobs (country, created_at DESC, id) WHERE is_active;
CREATE INDEX IF NOT EXISTS public_jobs_active_created_id_idx ON public.public_jobs (created_at DESC, id) WHERE is_active;
CREATE OR REPLACE FUNCTION public.search_catalog_jobs(p_country text DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  _uid uuid := auth.uid(); _ids uuid[]; _cards jsonb; _total integer; _countries jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50 OR p_offset IS NULL OR p_offset < 0 OR p_offset > 1000000
     OR (p_country IS NOT NULL AND (length(p_country) > 100 OR btrim(p_country) = '')) THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
  -- Same lock as unlock_job: Premium page reads cannot race the daily detail cap.
  PERFORM pg_advisory_xact_lock(hashtextextended('job_unlock:' || _uid::text, 0));
  WITH filtered AS MATERIALIZED (
    SELECT j.id, j.created_at FROM public.public_jobs j
    WHERE j.is_active AND (p_country IS NULL OR j.country = p_country)
  )
  SELECT (SELECT count(*)::integer FROM filtered),
    ARRAY(SELECT id FROM filtered ORDER BY created_at DESC, id LIMIT p_limit OFFSET p_offset)
    INTO _total, _ids;
  -- Reuse the protected card path; never return raw catalog rows.
  SELECT COALESCE(jsonb_agg(c.card ORDER BY ord.n), '[]'::jsonb) INTO _cards
    FROM public.job_cards_for(_uid, _ids) c
    JOIN unnest(_ids) WITH ORDINALITY ord(id,n) ON ord.id = c.job_id;
  SELECT COALESCE(jsonb_agg(country ORDER BY country), '[]'::jsonb) INTO _countries
    FROM (SELECT DISTINCT country FROM public.public_jobs WHERE is_active AND country IS NOT NULL AND btrim(country) <> '') x;
  RETURN jsonb_build_object('jobs', _cards, 'total', _total, 'limit', p_limit, 'offset', p_offset, 'countries', _countries);
END $function$;
REVOKE ALL ON FUNCTION public.search_catalog_jobs(text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_catalog_jobs(text,integer,integer) TO authenticated;