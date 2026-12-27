CREATE OR REPLACE FUNCTION public.catalog_candidate_ids(_restrict uuid[], _country text, _q_countries text[], _p1 text, _rest text[], _filters jsonb)
RETURNS TABLE(id uuid, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan AS $f$
#variable_conflict use_column
DECLARE
  f jsonb := COALESCE(_filters, '{}'::jsonb);
  _countries text[]; _categories text[]; _facets text[]; _professions text[]; _languages text[]; _benefits text[];
  _kind text; _job_type text; _region text; _pay_min numeric; _pay_max numeric; _prof text;
  _winter boolean; _summer boolean; _immediate boolean; _accommodation boolean; _english boolean;
BEGIN
  IF jsonb_typeof(f) = 'null' THEN f := '{}'::jsonb; END IF;
  IF jsonb_typeof(f) <> 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(f) k WHERE k NOT IN
        ('countries','categories','kind','facets','job_type','region','pay_min','pay_max','professions','languages','benefits','pay_unit','pay_currency','pay_unknown'))
     OR (f ? 'kind' AND (jsonb_typeof(f->'kind') <> 'string' OR f->>'kind' NOT IN ('seasonal','permanent')))
     OR (f ? 'job_type' AND (jsonb_typeof(f->'job_type') <> 'string' OR f->>'job_type' NOT IN ('full_time','part_time','remote')))
     OR (f ? 'region' AND (jsonb_typeof(f->'region') <> 'string' OR length(f->>'region') > 80))
     OR (f ? 'pay_unit' AND (jsonb_typeof(f->'pay_unit') <> 'string' OR f->>'pay_unit' NOT IN ('hour','month','year')))
     OR (f ? 'pay_currency' AND (jsonb_typeof(f->'pay_currency') <> 'string' OR f->>'pay_currency' NOT IN ('CZK','EUR','NOK','SEK','DKK','CHF','GBP','USD','CAD','AUD','PLN','HUF','RON','UAH')))
     OR (f ? 'pay_unknown' AND jsonb_typeof(f->'pay_unknown') <> 'boolean')
     OR (f ? 'pay_min' AND (jsonb_typeof(f->'pay_min') <> 'number' OR (f->>'pay_min')::numeric NOT BETWEEN 0 AND 1000000))
     OR (f ? 'pay_max' AND (jsonb_typeof(f->'pay_max') <> 'number' OR (f->>'pay_max')::numeric NOT BETWEEN 0 AND 1000000)) THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
  IF f ? 'pay_min' AND f ? 'pay_max' AND (f->>'pay_min')::numeric > (f->>'pay_max')::numeric THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE='22023';
  END IF;
  IF (f ? 'pay_min' OR f ? 'pay_max') AND coalesce(f->>'pay_currency','EUR') <> 'CZK'
     AND NOT EXISTS (SELECT 1 FROM public.exchange_rates r WHERE r.currency=coalesce(f->>'pay_currency','EUR')
       AND r.rate_date BETWEEN current_date-7 AND current_date AND r.czk_per_unit>0) THEN
    RAISE EXCEPTION 'pay_rate_unavailable' USING ERRCODE='22023';
  END IF;
  _countries := public.offer_filter_texts(f->'countries', 40, 100);
  _categories := public.offer_filter_texts(f->'categories', 20, 40);
  _facets := COALESCE(public.offer_filter_texts(f->'facets', 5, 20), '{}');
  _professions := public.offer_filter_texts(f->'professions', 10, 60);
  _languages := public.offer_filter_texts(f->'languages', 10, 2);
  _benefits := public.offer_filter_texts(f->'benefits', 10, 30);
  IF EXISTS (SELECT 1 FROM unnest(_languages) l WHERE l !~ '^[a-z]{2}$')
     OR NOT COALESCE(_benefits, '{}') <@ ARRAY['accommodation','food','company_car','travel_allowance','health_insurance','training','relocation_support','performance_bonus','remote_work','flexible_hours'] THEN
    RAISE EXCEPTION 'invalid_search_parameters' USING ERRCODE = '22023';
  END IF;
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
    -- Same documented unit/currency and explicit unknown inclusion in both reader paths.
    AND CASE WHEN _pay_min IS NULL AND _pay_max IS NULL THEN true
      WHEN j.salary_is_estimated OR (j.salary_min IS NULL AND j.salary_max IS NULL AND coalesce(j.salary,'') !~ '[0-9]')
        THEN coalesce((f->>'pay_unknown')::boolean,false)
      ELSE public.pay_filter_matches(j,f) END
    AND (_prof IS NULL OR public.job_search_text(j.title, j.title_cs) ~ _prof)
    -- Languages: the offer must document its requirements and the chosen languages must cover all of them.
    AND (_languages IS NULL OR (cardinality(public.job_required_languages(j.language_requirements)) > 0
                                AND public.job_required_languages(j.language_requirements) <@ _languages))
    -- Benefits: every chosen benefit must be documented on the offer; unknown never counts.
    AND (_benefits IS NULL OR ((j.benefits <> '[]'::jsonb OR j.accommodation = 'included')
                               AND public.job_benefit_tags(j.benefits, j.accommodation) @> _benefits));
END $f$;

ALTER FUNCTION public.pay_filter_matches(public.public_jobs,jsonb) SECURITY INVOKER;
