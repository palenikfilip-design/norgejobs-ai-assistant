
CREATE TABLE public.exchange_rates (
  currency text PRIMARY KEY,
  czk_per_unit numeric NOT NULL CHECK (czk_per_unit > 0),
  rate_date date NOT NULL,
  source text NOT NULL DEFAULT 'ČNB denní kurz',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.exchange_rates TO anon, authenticated;
GRANT ALL ON public.exchange_rates TO service_role;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read exchange rates" ON public.exchange_rates FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.minimum_wages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country text NOT NULL,
  country_code text NOT NULL,
  sector text NOT NULL DEFAULT 'general' CHECK (sector IN ('general','hospitality','agriculture')),
  hourly_amount numeric NOT NULL CHECK (hourly_amount > 0),
  currency text NOT NULL,
  year integer NOT NULL,
  valid_from date NOT NULL,
  label text NOT NULL DEFAULT 'zákonné minimum',
  source_url text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country, sector, valid_from)
);
GRANT SELECT ON public.minimum_wages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.minimum_wages TO authenticated;
GRANT ALL ON public.minimum_wages TO service_role;
ALTER TABLE public.minimum_wages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read minimum wages" ON public.minimum_wages FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins insert minimum wages" ON public.minimum_wages FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins update minimum wages" ON public.minimum_wages FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins delete minimum wages" ON public.minimum_wages FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE TRIGGER minimum_wages_updated_at BEFORE UPDATE ON public.minimum_wages FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

INSERT INTO public.minimum_wages (country, country_code, sector, hourly_amount, currency, year, valid_from, label, source_url, notes) VALUES
('Germany','DE','general',13.90,'EUR',2026,'2026-01-01','zákonné minimum','https://www.mindestlohn-kommission.de/de/Gesetzlicher-Mindestlohn/Hoehe-und-Anpassung-des-Mindestlohns/hoehe-und-anpassung-des-mindestlohns_node',NULL),
('Netherlands','NL','general',14.99,'EUR',2026,'2026-07-01','zákonné minimum','https://www.rijksoverheid.nl/themas/werk/minimumloon/bedragen-minimumloon/bedragen-minimumloon-2026','21+ let'),
('France','FR','general',12.31,'EUR',2026,'2026-06-01','zákonné minimum','https://boss.gouv.fr/portail/accueil/table-des-parametres/donnees-generales.html','SMIC brut, metropolitní Francie'),
('United Kingdom','GB','general',12.71,'GBP',2026,'2026-04-01','zákonné minimum','https://www.gov.uk/government/news/national-living-wage-increases-to-1271-per-hour','National Living Wage, 21+'),
('Ireland','IE','general',14.15,'EUR',2026,'2026-01-01','zákonné minimum','https://www.gov.ie/en/department-of-enterprise-tourism-and-employment/publications/national-minimum-wage-increase-on-1-january-2025/','20+ let'),
('Poland','PL','general',31.40,'PLN',2026,'2026-01-01','zákonné minimum','https://dziennikustaw.gov.pl/DU/2025/1242','minimální hodinová sazba (civilní smlouvy); měsíční minimum 4806 zł'),
('Czech Republic','CZ','general',134.40,'CZK',2026,'2026-01-01','zákonné minimum','https://mpsv.gov.cz/minimalni-mzda',NULL),
('Slovakia','SK','general',5.259,'EUR',2026,'2026-01-01','zákonné minimum','https://www.ip.gov.sk/vysielanie-zamestnancov/odmenovanie/minimalna-mzda/',NULL),
('Norway','NO','hospitality',215.29,'NOK',2026,'2026-11-06','minimum dle kolektivní smlouvy','https://www.arbeidstilsynet.no/lonn-og-ansettelse/lonn/minstelonn/','allmenngjort: overnatting, servering og catering – begynnerlønn 20+'),
('Norway','NO','agriculture',162.90,'NOK',2025,'2025-06-15','minimum dle kolektivní smlouvy','https://www.arbeidstilsynet.no/lonn-og-ansettelse/lonn/minstelonn/','allmenngjort: ferie- og innhøstingshjelp, nybegynner 18+');

CREATE TABLE public.cnb_fetch_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  request_id bigint,
  requested_at timestamptz,
  last_parsed_at timestamptz,
  last_error text
);
GRANT ALL ON public.cnb_fetch_state TO service_role;
ALTER TABLE public.cnb_fetch_state ENABLE ROW LEVEL SECURITY;
INSERT INTO public.cnb_fetch_state (id) VALUES (true);

CREATE OR REPLACE FUNCTION public.cnb_request_rates()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _rid bigint;
BEGIN
  SELECT net.http_get('https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt') INTO _rid;
  UPDATE public.cnb_fetch_state SET request_id = _rid, requested_at = now() WHERE id;
  RETURN _rid;
END $$;

CREATE OR REPLACE FUNCTION public.cnb_store_rates()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _rid bigint; _body text; _status int; _date date; _line text; _p text[]; _n int := 0;
BEGIN
  SELECT request_id INTO _rid FROM public.cnb_fetch_state WHERE id;
  IF _rid IS NULL THEN RETURN 0; END IF;
  SELECT content, status_code INTO _body, _status FROM net._http_response WHERE id = _rid;
  IF _body IS NULL OR _status <> 200 THEN
    UPDATE public.cnb_fetch_state SET last_error = 'no response / status ' || coalesce(_status::text,'null') WHERE id;
    RETURN 0;
  END IF;
  _date := to_date(split_part(split_part(_body, E'\n', 1), ' ', 1), 'DD.MM.YYYY');
  FOREACH _line IN ARRAY string_to_array(_body, E'\n') LOOP
    _p := string_to_array(trim(_line), '|');
    IF array_length(_p,1) = 5 AND _p[4] ~ '^[A-Z]{3}$' THEN
      INSERT INTO public.exchange_rates (currency, czk_per_unit, rate_date, updated_at)
      VALUES (_p[4], replace(_p[5], ',', '.')::numeric / _p[3]::numeric, _date, now())
      ON CONFLICT (currency) DO UPDATE SET czk_per_unit = EXCLUDED.czk_per_unit, rate_date = EXCLUDED.rate_date, updated_at = now();
      _n := _n + 1;
    END IF;
  END LOOP;
  INSERT INTO public.exchange_rates (currency, czk_per_unit, rate_date) VALUES ('CZK', 1, coalesce(_date, current_date))
  ON CONFLICT (currency) DO UPDATE SET rate_date = EXCLUDED.rate_date, updated_at = now();
  UPDATE public.cnb_fetch_state SET last_parsed_at = now(), last_error = NULL WHERE id;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.cnb_request_rates() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cnb_store_rates() FROM public, anon, authenticated;

SELECT cron.schedule('cnb-rates-request', '40 13 * * *', 'SELECT public.cnb_request_rates()');
SELECT cron.schedule('cnb-rates-store', '50 13 * * *', 'SELECT public.cnb_store_rates()');

ALTER TABLE public.public_jobs
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN english_ok boolean NOT NULL DEFAULT false,
  ADD COLUMN starts_immediately boolean NOT NULL DEFAULT false,
  ADD COLUMN season_kind text CHECK (season_kind IN ('winter','summer')),
  ADD COLUMN season_years text,
  ADD COLUMN quick_facts_at timestamptz;

CREATE OR REPLACE FUNCTION public.job_quick_facts(_title text, _desc text, _skill text, _fs jsonb, _seasonal boolean, _ref timestamptz)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  _t text := lower(coalesce(_title,'') || ' ' || left(coalesce(_desc,''), 6000));
  _noexp boolean; _imm boolean; _w boolean := false; _s boolean := false; _kind text; _years text; _m text[];
  _y int := extract(year from (_ref AT TIME ZONE 'UTC'))::int;
  _mo int := extract(month from (_ref AT TIME ZONE 'UTC'))::int;
BEGIN
  _noexp := coalesce(_skill = 'manual', false) AND _t ~ '(no (prior |previous )?experience (is )?(required|needed|necessary)|experience (is )?not required|keine (berufs)?erfahrung (erforderlich|notwendig|nötig)|ohne (berufs)?erfahrung|keine vorkenntnisse|ohne vorkenntnisse|quereinsteiger|bez praxe|praxe není nutná|ingen erfaring|ingen krav til erfaring|ingen erfarenhet|ingen tidigare erfarenhet|inga krav på erfarenhet)';
  _imm := _t ~ '(ab sofort|sofortige[rn]? (eintritt|start|beginn)|start immediately|immediate start|available immediately|nástup ihned|okamžitý nástup|tiltredelse snarest|snarest mulig|tillträde omgående|omgående tillträde)';
  IF coalesce(_seasonal,false) THEN
    _w := _t ~ '\m(winter\w*|wintersaison|ski|skiing|skigebiet\w*|zimní|zima|vinter\w*|skisesong\w*|skisäsong\w*)\M';
    _s := _t ~ '\m(summer|sommer\w*|sommar\w*|letní|léto)\M';
    IF _w AND NOT _s THEN
      _kind := 'winter';
      _m := regexp_match(_t, '(20[2-3][0-9])\s*[/–-]\s*(?:20)?([2-3][0-9])\M');
      IF _m IS NOT NULL AND (_m[2])::int = ((_m[1])::int + 1) % 100 THEN
        _years := _m[1] || '/' || _m[2];
      ELSIF _ref IS NOT NULL THEN
        IF _mo >= 5 THEN _years := _y || '/' || lpad(((_y + 1) % 100)::text, 2, '0');
        ELSE _years := (_y - 1) || '/' || lpad((_y % 100)::text, 2, '0'); END IF;
      END IF;
    ELSIF _s AND NOT _w THEN
      _kind := 'summer';
      _m := regexp_match(_t, '(?:summer|sommer\w*|sommar\w*|letní sezóna|léto)\s*(20[2-3][0-9])');
      IF _m IS NOT NULL THEN _years := _m[1];
      ELSIF _ref IS NOT NULL THEN _years := (CASE WHEN _mo <= 8 THEN _y ELSE _y + 1 END)::text; END IF;
    END IF;
  END IF;
  RETURN jsonb_build_object(
    'beginner_friendly', _noexp,
    'english_ok', coalesce((_fs->>'language_ok')::boolean, false) AND NOT coalesce((_fs->>'requires_local_language')::boolean, false),
    'starts_immediately', _imm,
    'season_kind', _kind,
    'season_years', CASE WHEN _kind IS NULL THEN NULL ELSE _years END
  );
END $$;

CREATE OR REPLACE FUNCTION public.public_jobs_set_quick_facts()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
END $$;

CREATE TRIGGER trg_public_jobs_quick_facts
BEFORE INSERT OR UPDATE OF title, description, skill_class, foreigner_signals, is_seasonal, posted_at
ON public.public_jobs FOR EACH ROW EXECUTE FUNCTION public.public_jobs_set_quick_facts();

CREATE OR REPLACE FUNCTION public.backfill_job_quick_facts(_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n integer;
BEGIN
  WITH b AS (
    SELECT id, public.job_quick_facts(title, description, skill_class::text, foreigner_signals, is_seasonal, coalesce(posted_at, created_at)) f
    FROM public.public_jobs WHERE quick_facts_at IS NULL ORDER BY is_active DESC LIMIT _limit
  )
  UPDATE public.public_jobs j SET
    beginner_friendly = (b.f->>'beginner_friendly')::boolean,
    english_ok = (b.f->>'english_ok')::boolean,
    starts_immediately = (b.f->>'starts_immediately')::boolean,
    season_kind = b.f->>'season_kind',
    season_years = b.f->>'season_years',
    quick_facts_at = now(),
    updated_at = j.updated_at
  FROM b WHERE b.id = j.id;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.backfill_job_quick_facts(integer) FROM public, anon, authenticated;
