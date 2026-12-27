-- Name → ISO code for languages typed by employers; NULL when not recognised.
CREATE OR REPLACE FUNCTION public.language_name_code(_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN n ~ '^[a-z]{2}$' THEN n ELSE CASE n
      WHEN 'angličtina' THEN 'en' WHEN 'anglictina' THEN 'en' WHEN 'anglický' THEN 'en' WHEN 'english' THEN 'en' WHEN 'englisch' THEN 'en'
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
    END END
  FROM (SELECT lower(btrim(COALESCE(_name, ''))) AS n) x
$function$;
REVOKE ALL ON FUNCTION public.language_name_code(text) FROM PUBLIC, anon, authenticated;

-- Catalog rows store plain codes (fast path, as before). Only rows that hold {language, level}
-- objects (employer offers) go through the name mapping; one unrecognised entry makes the
-- whole requirement unknown.
CREATE OR REPLACE FUNCTION public.job_required_languages(_v jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE _out text[];
BEGIN
  IF _v IS NULL OR jsonb_typeof(_v) <> 'array' OR _v = '[]'::jsonb THEN RETURN '{}'::text[]; END IF;
  IF NOT jsonb_path_exists(_v, '$[*] ? (@.type() == "object")') THEN
    SELECT COALESCE(array_agg(DISTINCT lower(e) ORDER BY lower(e)), '{}') INTO _out
      FROM jsonb_array_elements_text(_v) e WHERE lower(e) ~ '^[a-z]{2}$';
    RETURN _out;
  END IF;
  SELECT CASE WHEN bool_or(c.code IS NULL) THEN '{}'::text[] ELSE array_agg(DISTINCT c.code ORDER BY c.code) END INTO _out
    FROM (SELECT public.language_name_code(CASE jsonb_typeof(x) WHEN 'string' THEN x #>> '{}' WHEN 'object' THEN x->>'language' END) AS code
          FROM jsonb_array_elements(_v) x) c;
  RETURN COALESCE(_out, '{}'::text[]);
END $function$;