-- Owner decision 27. 12. 2026: a locked card may show structured language requirements and
-- general benefit tags, and both may be filtered. Only documented facts; the original benefit
-- wording never leaves the server for a locked card.

CREATE OR REPLACE FUNCTION public.job_required_languages(_v jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(array_agg(DISTINCT lower(e) ORDER BY lower(e)), '{}')
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_v) = 'array' THEN _v ELSE '[]'::jsonb END) e
  WHERE lower(e) ~ '^[a-z]{2}$'
$$;

-- Fixed vocabulary only: a benefit that is not on this list produces no tag at all.
CREATE OR REPLACE FUNCTION public.job_benefit_tags(_benefits jsonb, _accommodation text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(array_agg(DISTINCT t.tag ORDER BY t.tag), '{}') FROM (
    SELECT CASE lower(btrim(e))
      WHEN 'ubytování' THEN 'accommodation'
      WHEN 'stravování' THEN 'food' WHEN 'stravenky' THEN 'food'
      WHEN 'služební auto' THEN 'company_car'
      WHEN 'doprava' THEN 'travel_allowance' WHEN 'cestovné' THEN 'travel_allowance' WHEN 'cestovní náhrady' THEN 'travel_allowance'
      WHEN 'pojištění' THEN 'health_insurance'
      WHEN 'školení' THEN 'training' WHEN 'jazykový kurz' THEN 'training'
      WHEN 'relokační příspěvek' THEN 'relocation_support'
      WHEN 'bonusy' THEN 'performance_bonus' WHEN '13. plat' THEN 'performance_bonus'
      WHEN 'home office' THEN 'remote_work'
      WHEN 'flexibilní pracovní doba' THEN 'flexible_hours'
    END AS tag
    FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_benefits) = 'array' THEN _benefits ELSE '[]'::jsonb END) e
    UNION ALL SELECT 'accommodation' WHERE _accommodation = 'included'
  ) t WHERE t.tag IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.job_required_languages(jsonb), public.job_benefit_tags(jsonb, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.job_preview(j public_jobs)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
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
    'view_count', j.view_count, 'is_employer', j.source_portal = 'employer', 'is_active', j.is_active)
  || jsonb_build_object(
    'languages_required', to_jsonb(public.job_required_languages(j.language_requirements)),
    'benefit_tags', to_jsonb(public.job_benefit_tags(j.benefits, j.accommodation)));
$function$;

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
        ('countries','categories','kind','facets','job_type','region','pay_min','pay_max','professions','languages','benefits'))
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
    -- Pay filters use the normalised monthly EUR figure only; offers without it never match.
    AND (_pay_min IS NULL OR j.salary_normalized_eur >= _pay_min)
    AND (_pay_max IS NULL OR j.salary_normalized_eur <= _pay_max)
    AND (_prof IS NULL OR public.job_search_text(j.title, j.title_cs) ~ _prof)
    -- Languages: the offer must document its requirements and the chosen languages must cover all of them.
    AND (_languages IS NULL OR (cardinality(public.job_required_languages(j.language_requirements)) > 0
                                AND public.job_required_languages(j.language_requirements) <@ _languages))
    -- Benefits: every chosen benefit must be documented on the offer; unknown never counts.
    AND (_benefits IS NULL OR ((j.benefits <> '[]'::jsonb OR j.accommodation = 'included')
                               AND public.job_benefit_tags(j.benefits, j.accommodation) @> _benefits));
END $f$;
