CREATE OR REPLACE FUNCTION public.search_catalog_jobs(p_country text DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_query text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan AS $function$
DECLARE
  _uid uuid := auth.uid(); _ids uuid[]; _cards jsonb; _total integer; _countries jsonb;
  _q text := ''; _rec record; _tok text; _needle text; _concept text; _pat text;
  _q_countries text[] := '{}'; _q_codes text[] := '{}'; _occupations text[] := '{}'; _terms text[] := '{}';
  _patterns text[] := '{}'; _p1 text; _rest text[];
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50 OR p_offset IS NULL OR p_offset < 0 OR p_offset > 1000000
     OR (p_country IS NOT NULL AND (length(p_country) > 100 OR btrim(p_country) = ''))
     OR (p_query IS NOT NULL AND length(p_query) > 120) THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;

  IF p_query IS NOT NULL THEN _q := public.search_normalize(p_query); END IF;
  IF _q <> '' THEN
    _q := ' ' || _q || ' ';
    -- Known phrases as whole words, longest first: countries, occupations, filler words.
    FOR _rec IN
      SELECT s.kind, s.concept, s.term_norm, s.catalog_value FROM (
        SELECT DISTINCT ON (t.term_norm) t.kind, t.concept, t.term_norm, t.catalog_value
        FROM public.search_terms t WHERE t.kind IN ('country', 'occupation', 'stopword')
        ORDER BY t.term_norm, CASE t.kind WHEN 'country' THEN 0 WHEN 'occupation' THEN 1 ELSE 2 END, t.concept
      ) s
      WHERE position(' ' || s.term_norm || ' ' in _q) > 0
      ORDER BY length(s.term_norm) DESC, s.term_norm
    LOOP
      _needle := ' ' || _rec.term_norm || ' ';
      IF position(_needle in _q) = 0 THEN CONTINUE; END IF;
      WHILE position(_needle in _q) > 0 LOOP _q := replace(_q, _needle, ' '); END LOOP;
      IF _rec.kind = 'country' AND NOT _rec.concept = ANY(_q_codes) THEN
        _q_codes := _q_codes || _rec.concept; _q_countries := _q_countries || _rec.catalog_value;
      ELSIF _rec.kind = 'occupation' AND NOT _rec.concept = ANY(_occupations) THEN
        _occupations := _occupations || _rec.concept;
      END IF;
    END LOOP;
    -- Remaining words: a simple inflected form of a known one-word occupation, otherwise plain text.
    IF btrim(_q) <> '' THEN
      FOREACH _tok IN ARRAY regexp_split_to_array(btrim(_q), ' +') LOOP
        SELECT t.concept INTO _concept FROM public.search_terms t
          WHERE t.kind = 'occupation' AND length(t.term_norm) >= 4 AND position(' ' in t.term_norm) = 0
            AND left(_tok, length(t.term_norm)) = t.term_norm
            AND length(_tok) - length(t.term_norm) BETWEEN 1 AND CASE WHEN length(t.term_norm) >= 5 THEN 3 ELSE 1 END
          ORDER BY length(t.term_norm) DESC, t.concept LIMIT 1;
        IF _concept IS NOT NULL THEN
          IF NOT _concept = ANY(_occupations) THEN _occupations := _occupations || _concept; END IF;
        ELSIF NOT _tok = ANY(_terms) THEN
          _terms := _terms || _tok;
        END IF;
      END LOOP;
    END IF;
    -- One pattern per recognised occupation (every synonym in every language) and per free word; all must match.
    FOREACH _concept IN ARRAY _occupations LOOP
      SELECT string_agg(CASE WHEN x.whole THEN '\m' || x.term_norm || '\M' ELSE x.term_norm END, '|' ORDER BY x.term_norm) INTO _pat
        FROM (SELECT t.term_norm, bool_or(t.whole_word) AS whole FROM public.search_terms t
              WHERE t.kind = 'occupation' AND t.concept = _concept GROUP BY t.term_norm) x;
      _patterns := _patterns || _pat;
    END LOOP;
    FOREACH _tok IN ARRAY _terms LOOP
      _patterns := _patterns || CASE WHEN length(_tok) <= 2 THEN '\m' || _tok || '\M' ELSE _tok END;
    END LOOP;
    IF cardinality(_patterns) > 8 THEN RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023'; END IF;
    _p1 := _patterns[1];
    IF cardinality(_patterns) > 1 THEN _rest := _patterns[2:]; END IF;
  END IF;

  -- Same lock as unlock_job: Premium page reads cannot race the daily detail cap.
  PERFORM pg_advisory_xact_lock(hashtextextended('job_unlock:' || _uid::text, 0));
  WITH filtered AS MATERIALIZED (
    SELECT j.id, j.created_at FROM public.public_jobs j
    WHERE j.is_active AND (p_country IS NULL OR j.country = p_country)
      AND (cardinality(_q_countries) = 0 OR j.country = ANY(_q_countries))
      AND (_p1 IS NULL OR public.job_search_text(j.title, j.title_cs) ~ _p1)
      AND (_rest IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(_rest) p WHERE public.job_search_text(j.title, j.title_cs) !~ p))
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
  RETURN jsonb_build_object('jobs', _cards, 'total', _total, 'limit', p_limit, 'offset', p_offset, 'countries', _countries,
    'query', jsonb_build_object(
      'countries', to_jsonb(_q_countries), 'country_codes', to_jsonb(_q_codes), 'terms', to_jsonb(_terms),
      'occupations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'labels',
          (SELECT jsonb_object_agg(t.lang, t.term) FROM public.search_terms t WHERE t.kind = 'occupation' AND t.concept = o.id AND t.is_primary)) ORDER BY o.n)
        FROM unnest(_occupations) WITH ORDINALITY o(id, n)), '[]'::jsonb)));
END $function$;
