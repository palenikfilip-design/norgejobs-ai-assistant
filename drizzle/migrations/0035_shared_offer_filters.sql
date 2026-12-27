
-- Structured offer filters shared by the whole catalog and by recommended results.
-- Every condition reads only what a locked card already shows (country, region, category,
-- job type, normalised pay, quick facts, title) so a filter can never reveal hidden data.

CREATE OR REPLACE FUNCTION public.job_type_kind(_t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN _t IS NULL THEN NULL
    WHEN _t ~* '(part[ _-]?time|teilzeit|temps partiel|deltid|deeltijd|minijob)' THEN 'part_time'
    WHEN _t ~* '(full[ _-]?time|vollzeit|temps plein|heltid|voltijd)' THEN 'full_time'
  END
$$;

CREATE OR REPLACE FUNCTION public.offer_filter_texts(_v jsonb, _max_items integer, _max_len integer) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE _out text[];
BEGIN
  IF _v IS NULL OR jsonb_typeof(_v) = 'null' THEN RETURN NULL; END IF;
  IF jsonb_typeof(_v) <> 'array' OR jsonb_array_length(_v) > _max_items
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_v) e WHERE jsonb_typeof(e) <> 'string' OR length(e #>> '{}') > _max_len OR btrim(e #>> '{}') = '') THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(DISTINCT btrim(e #>> '{}')) INTO _out FROM jsonb_array_elements(_v) e;
  RETURN _out;
END $$;

CREATE OR REPLACE FUNCTION public.catalog_candidate_ids(_restrict uuid[], _country text, _q_countries text[], _p1 text, _rest text[], _filters jsonb)
RETURNS TABLE(id uuid, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan AS $f$
#variable_conflict use_column
DECLARE
  f jsonb := COALESCE(_filters, '{}'::jsonb);
  _countries text[]; _categories text[]; _facets text[]; _professions text[];
  _kind text; _job_type text; _region text; _pay_min numeric; _pay_max numeric; _prof text;
  _winter boolean; _summer boolean; _immediate boolean; _accommodation boolean; _english boolean;
BEGIN
  IF jsonb_typeof(f) = 'null' THEN f := '{}'::jsonb; END IF;
  IF jsonb_typeof(f) <> 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(f) k WHERE k NOT IN
        ('countries','categories','kind','facets','job_type','region','pay_min','pay_max','professions'))
     OR (f ? 'kind' AND (jsonb_typeof(f->'kind') <> 'string' OR f->>'kind' NOT IN ('seasonal','permanent')))
     OR (f ? 'job_type' AND (jsonb_typeof(f->'job_type') <> 'string' OR f->>'job_type' NOT IN ('full_time','part_time','remote')))
     OR (f ? 'region' AND (jsonb_typeof(f->'region') <> 'string' OR length(f->>'region') > 80))
     OR (f ? 'pay_min' AND (jsonb_typeof(f->'pay_min') <> 'number' OR (f->>'pay_min')::numeric NOT BETWEEN 0 AND 1000000))
     OR (f ? 'pay_max' AND (jsonb_typeof(f->'pay_max') <> 'number' OR (f->>'pay_max')::numeric NOT BETWEEN 0 AND 1000000)) THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
  _countries := public.offer_filter_texts(f->'countries', 40, 100);
  _categories := public.offer_filter_texts(f->'categories', 20, 40);
  _facets := COALESCE(public.offer_filter_texts(f->'facets', 5, 20), '{}');
  _professions := public.offer_filter_texts(f->'professions', 10, 60);
  IF NOT _facets <@ ARRAY['winter','summer','immediate','accommodation','english']
     OR EXISTS (SELECT 1 FROM unnest(_categories) c WHERE NOT EXISTS (SELECT 1 FROM public.display_categories d WHERE d.id = c))
     OR EXISTS (SELECT 1 FROM unnest(_professions) p WHERE NOT EXISTS (SELECT 1 FROM public.search_terms t WHERE t.kind = 'occupation' AND t.concept = p)) THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(lower(c)) INTO _countries FROM unnest(_countries) c;
  _kind := f->>'kind'; _job_type := f->>'job_type';
  _region := NULLIF(public.search_normalize(f->>'region'), '');
  _pay_min := (f->>'pay_min')::numeric; _pay_max := (f->>'pay_max')::numeric;
  _winter := 'winter' = ANY(_facets); _summer := 'summer' = ANY(_facets); _immediate := 'immediate' = ANY(_facets);
  _accommodation := 'accommodation' = ANY(_facets); _english := 'english' = ANY(_facets);
  -- Any selected profession may match; same synonyms and word rules as the text search.
  IF _professions IS NOT NULL THEN
    SELECT string_agg(CASE WHEN x.whole THEN '\m' || x.term_norm || '\M' ELSE x.term_norm END, '|' ORDER BY x.term_norm) INTO _prof
      FROM (SELECT t.term_norm, bool_or(t.whole_word) AS whole FROM public.search_terms t
            WHERE t.kind = 'occupation' AND t.concept = ANY(_professions) GROUP BY t.term_norm) x;
  END IF;

  RETURN QUERY
  SELECT j.id, j.created_at FROM public.public_jobs j
  WHERE j.is_active
    AND (_restrict IS NULL OR j.id = ANY(_restrict))
    AND (_country IS NULL OR j.country = _country)
    AND (_q_countries IS NULL OR cardinality(_q_countries) = 0 OR j.country = ANY(_q_countries))
    AND (_p1 IS NULL OR public.job_search_text(j.title, j.title_cs) ~ _p1)
    AND (_rest IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(_rest) p WHERE public.job_search_text(j.title, j.title_cs) !~ p))
    AND (_countries IS NULL OR lower(j.country) = ANY(_countries))
    AND (_categories IS NULL OR j.display_category = ANY(_categories))
    -- Unknown seasonality matches neither choice: nothing is guessed.
    AND (_kind IS NULL
         OR (_kind = 'seasonal' AND (j.is_seasonal IS TRUE OR j.season_kind IS NOT NULL))
         OR (_kind = 'permanent' AND j.is_seasonal IS FALSE AND j.season_kind IS NULL))
    AND (NOT _winter OR j.season_kind = 'winter')
    AND (NOT _summer OR j.season_kind = 'summer')
    AND (NOT _immediate OR j.starts_immediately)
    AND (NOT _accommodation OR j.accommodation = 'included')
    AND (NOT _english OR j.english_ok)
    AND (_job_type IS NULL
         OR (_job_type = 'remote' AND (lower(j.country) = 'remote' OR j.job_type ~* '(remote|home[ -]?office|telework)'))
         OR (_job_type <> 'remote' AND public.job_type_kind(j.job_type) = _job_type))
    -- The same region text a locked card shows.
    AND (_region IS NULL OR position(_region in public.search_normalize(
           COALESCE(NULLIF(j.region, ''), NULLIF(btrim(split_part(COALESCE(j.location, ''), ',', 1)), ''), ''))) > 0)
    -- Pay filters use the normalised monthly EUR figure only; offers without it never match.
    AND (_pay_min IS NULL OR j.salary_normalized_eur >= _pay_min)
    AND (_pay_max IS NULL OR j.salary_normalized_eur <= _pay_max)
    AND (_prof IS NULL OR public.job_search_text(j.title, j.title_cs) ~ _prof);
END $f$;
REVOKE ALL ON FUNCTION public.catalog_candidate_ids(uuid[], text, text[], text, text[], jsonb) FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.search_catalog_jobs(text, integer, integer, text);
CREATE FUNCTION public.search_catalog_jobs(p_country text DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_query text DEFAULT NULL, p_filters jsonb DEFAULT NULL)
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
  -- One candidate set for the count and the page; the same function filters recommended results.
  WITH filtered AS MATERIALIZED (
    SELECT c.id, c.created_at FROM public.catalog_candidate_ids(NULL, p_country, _q_countries, _p1, _rest, p_filters) c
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

REVOKE ALL ON FUNCTION public.search_catalog_jobs(text, integer, integer, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_catalog_jobs(text, integer, integer, text, jsonb) TO authenticated;

-- Recommended results: which of the given catalog offers pass the same filters. Returns ids only.
CREATE OR REPLACE FUNCTION public.filter_job_ids(p_ids uuid[], p_filters jsonb) RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_ids IS NULL OR cardinality(p_ids) > 2000 THEN RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023'; END IF;
  RETURN ARRAY(SELECT c.id FROM public.catalog_candidate_ids(p_ids, NULL, NULL, NULL, NULL, p_filters) c ORDER BY c.id);
END $$;
REVOKE ALL ON FUNCTION public.filter_job_ids(uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.filter_job_ids(uuid[], jsonb) TO authenticated;

-- Choices offered by the filters: display categories and dictionary professions with their labels.
CREATE OR REPLACE FUNCTION public.catalog_filter_options() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'cs', d.label_cs, 'en', d.label_en) ORDER BY d.sort_order, d.id)
                   FROM public.display_categories d), '[]'::jsonb),
    'occupations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.concept, 'labels', o.labels) ORDER BY o.concept)
                   FROM (SELECT t.concept, jsonb_object_agg(t.lang, t.term) AS labels FROM public.search_terms t
                         WHERE t.kind = 'occupation' AND t.is_primary GROUP BY t.concept) o), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.catalog_filter_options() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.catalog_filter_options() TO authenticated;
REVOKE ALL ON FUNCTION public.job_type_kind(text), public.offer_filter_texts(jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
