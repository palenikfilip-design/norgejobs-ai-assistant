-- Reverses 0037_employer_offer_documented_facts_in_filters and 0038_fast_required_languages.
CREATE OR REPLACE FUNCTION public.job_required_languages(_v jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO '' AS $function$
  SELECT COALESCE(array_agg(DISTINCT lower(e) ORDER BY lower(e)), '{}')
  FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(_v) = 'array' THEN _v ELSE '[]'::jsonb END) e
  WHERE lower(e) ~ '^[a-z]{2}$'
$function$;
DROP FUNCTION IF EXISTS public.language_name_code(text);

CREATE OR REPLACE FUNCTION public.job_benefit_tags(_benefits jsonb, _accommodation text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO '' AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.public_jobs_set_quick_facts() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE f jsonb;
BEGIN
  f := public.job_quick_facts(NEW.title, NEW.description, NEW.skill_class::text, NEW.foreigner_signals, NEW.is_seasonal, coalesce(NEW.posted_at, NEW.created_at, now()));
  NEW.beginner_friendly := (f->>'beginner_friendly')::boolean;
  NEW.english_ok := (f->>'english_ok')::boolean;
  NEW.starts_immediately := (f->>'starts_immediately')::boolean;
  NEW.season_kind := f->>'season_kind';
  NEW.season_years := f->>'season_years';
  NEW.quick_facts_at := now();
  RETURN NEW;
END $function$;
UPDATE public.public_jobs SET title = title WHERE source_portal = 'employer';
