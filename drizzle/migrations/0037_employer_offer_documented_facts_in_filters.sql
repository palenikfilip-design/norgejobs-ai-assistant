-- Documented language requirements as ISO codes. Catalog rows store codes; employer offers store
-- {language, level} with a typed name. One unrecognised entry makes the whole requirement unknown.
CREATE OR REPLACE FUNCTION public.job_required_languages(_v jsonb)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  WITH e AS (
    SELECT lower(btrim(CASE jsonb_typeof(x)
             WHEN 'string' THEN x #>> '{}'
             WHEN 'object' THEN COALESCE(x->>'language', '')
             ELSE '' END)) AS name
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_v) = 'array' THEN _v ELSE '[]'::jsonb END) x
  ), m AS (
    SELECT CASE WHEN name ~ '^[a-z]{2}$' THEN name ELSE CASE name
      WHEN 'angličtina' THEN 'en' WHEN 'anglictina' THEN 'en' WHEN 'anglický' THEN 'en' WHEN 'english' THEN 'en' WHEN 'englisch' THEN 'en' WHEN 'angličtina' THEN 'en'
      WHEN 'němčina' THEN 'de' WHEN 'nemcina' THEN 'de' WHEN 'německý' THEN 'de' WHEN 'nemčina' THEN 'de' WHEN 'german' THEN 'de' WHEN 'deutsch' THEN 'de'
      WHEN 'norština' THEN 'no' WHEN 'norstina' THEN 'no' WHEN 'nórčina' THEN 'no' WHEN 'norwegian' THEN 'no' WHEN 'norsk' THEN 'no'
      WHEN 'švédština' THEN 'sv' WHEN 'svedstina' THEN 'sv' WHEN 'švédčina' THEN 'sv' WHEN 'swedish' THEN 'sv' WHEN 'svenska' THEN 'sv'
      WHEN 'dánština' THEN 'da' WHEN 'danstina' THEN 'da' WHEN 'dánčina' THEN 'da' WHEN 'danish' THEN 'da' WHEN 'dansk' THEN 'da'
      WHEN 'finština' THEN 'fi' WHEN 'finstina' THEN 'fi' WHEN 'fínčina' THEN 'fi' WHEN 'finnish' THEN 'fi' WHEN 'suomi' THEN 'fi'
      WHEN 'francouzština' THEN 'fr' WHEN 'francouzstina' THEN 'fr' WHEN 'francúzština' THEN 'fr' WHEN 'french' THEN 'fr' WHEN 'français' THEN 'fr'
      WHEN 'italština' THEN 'it' WHEN 'italstina' THEN 'it' WHEN 'taliančina' THEN 'it' WHEN 'italian' THEN 'it' WHEN 'italiano' THEN 'it'
      WHEN 'španělština' THEN 'es' WHEN 'spanelstina' THEN 'es' WHEN 'španielčina' THEN 'es' WHEN 'spanish' THEN 'es' WHEN 'español' THEN 'es'
      WHEN 'nizozemština' THEN 'nl' WHEN 'nizozemstina' THEN 'nl' WHEN 'holandština' THEN 'nl' WHEN 'holandčina' THEN 'nl' WHEN 'dutch' THEN 'nl' WHEN 'nederlands' THEN 'nl'
      WHEN 'polština' THEN 'pl' WHEN 'polstina' THEN 'pl' WHEN 'poľština' THEN 'pl' WHEN 'polish' THEN 'pl' WHEN 'polski' THEN 'pl'
      WHEN 'čeština' THEN 'cs' WHEN 'cestina' THEN 'cs' WHEN 'český' THEN 'cs' WHEN 'czech' THEN 'cs'
      WHEN 'slovenština' THEN 'sk' WHEN 'slovenstina' THEN 'sk' WHEN 'slovenčina' THEN 'sk' WHEN 'slovak' THEN 'sk'
      WHEN 'maďarština' THEN 'hu' WHEN 'madarstina' THEN 'hu' WHEN 'maďarčina' THEN 'hu' WHEN 'hungarian' THEN 'hu' WHEN 'magyar' THEN 'hu'
      WHEN 'ukrajinština' THEN 'uk' WHEN 'ukrajinstina' THEN 'uk' WHEN 'ukrajinčina' THEN 'uk' WHEN 'ukrainian' THEN 'uk'
      WHEN 'rumunština' THEN 'ro' WHEN 'rumunstina' THEN 'ro' WHEN 'rumunčina' THEN 'ro' WHEN 'romanian' THEN 'ro'
    END END AS code FROM e
  )
  SELECT CASE WHEN COALESCE(bool_or(code IS NULL), false) THEN '{}'::text[]
              ELSE COALESCE(array_agg(DISTINCT code ORDER BY code), '{}') END
  FROM m
$function$;

-- General benefit tags from the fixed list; the tag ids themselves and the employer
-- form's "food" / "transport" switches are recognised too. Other text never becomes a tag.
CREATE OR REPLACE FUNCTION public.job_benefit_tags(_benefits jsonb, _accommodation text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(array_agg(DISTINCT t.tag ORDER BY t.tag), '{}') FROM (
    SELECT CASE
      WHEN lower(btrim(e)) = ANY (ARRAY['accommodation','food','company_car','travel_allowance','health_insurance','training','relocation_support','performance_bonus','remote_work','flexible_hours']) THEN lower(btrim(e))
      ELSE CASE lower(btrim(e))
        WHEN 'ubytování' THEN 'accommodation'
        WHEN 'stravování' THEN 'food' WHEN 'stravenky' THEN 'food'
        WHEN 'služební auto' THEN 'company_car'
        WHEN 'doprava' THEN 'travel_allowance' WHEN 'cestovné' THEN 'travel_allowance' WHEN 'cestovní náhrady' THEN 'travel_allowance' WHEN 'transport' THEN 'travel_allowance'
        WHEN 'pojištění' THEN 'health_insurance'
        WHEN 'školení' THEN 'training' WHEN 'jazykový kurz' THEN 'training'
        WHEN 'relokační příspěvek' THEN 'relocation_support'
        WHEN 'bonusy' THEN 'performance_bonus' WHEN '13. plat' THEN 'performance_bonus'
        WHEN 'home office' THEN 'remote_work'
        WHEN 'flexibilní pracovní doba' THEN 'flexible_hours'
      END END AS tag
    FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_benefits) = 'array' THEN _benefits ELSE '[]'::jsonb END) e
    UNION ALL SELECT 'accommodation' WHERE _accommodation = 'included'
  ) t WHERE t.tag IS NOT NULL
$function$;

-- Employer offers state "starts immediately" and their languages as structured fields,
-- so those documented facts count in addition to what the text says.
CREATE OR REPLACE FUNCTION public.public_jobs_set_quick_facts()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE f jsonb; _employer boolean := NEW.source_portal = 'employer';
BEGIN
  f := public.job_quick_facts(NEW.title, NEW.description, NEW.skill_class::text, NEW.foreigner_signals, NEW.is_seasonal, coalesce(NEW.posted_at, NEW.created_at, now()));
  NEW.beginner_friendly := (f->>'beginner_friendly')::boolean;
  NEW.english_ok := (f->>'english_ok')::boolean
    OR (_employer AND public.job_required_languages(NEW.language_requirements) = ARRAY['en']);
  NEW.starts_immediately := (f->>'starts_immediately')::boolean
    OR (_employer AND COALESCE(NEW.raw_data->'start_immediately' = 'true'::jsonb, false));
  NEW.season_kind := f->>'season_kind';
  NEW.season_years := f->>'season_years';
  NEW.quick_facts_at := now();
  RETURN NEW;
END $function$;

-- Recompute the facts of employer offers already in the catalog.
UPDATE public.public_jobs SET title = title WHERE source_portal = 'employer';