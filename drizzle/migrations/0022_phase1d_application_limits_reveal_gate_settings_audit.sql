-- 1) Employer access requires the employer role to still be present
CREATE OR REPLACE FUNCTION public.owns_company(_company_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.companies WHERE id = _company_id AND user_id = auth.uid())
     AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'employer')
$$;

ALTER POLICY "Owner updates own company" ON public.companies
  USING (auth.uid() = user_id AND public.has_role(auth.uid(), 'employer'))
  WITH CHECK (auth.uid() = user_id AND public.has_role(auth.uid(), 'employer'));

-- 2) Employer e-mail only for an offer the caller has unlocked today
CREATE OR REPLACE FUNCTION public.get_employer_job_contact_email(p_job_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _j public.employer_jobs; _c public.companies; _email text; _uid uuid := auth.uid(); _today date := public.app_today();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO _j FROM public.employer_jobs WHERE id = p_job_id;
  IF _j.id IS NULL OR _j.status <> 'published' OR _j.is_reported_hidden OR NOT ('email' = ANY(_j.contact_options)) THEN RETURN NULL; END IF;
  IF _j.public_job_id IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.job_unlocks u
        WHERE u.user_id = _uid AND u.unlock_date = _today AND u.job_id = _j.public_job_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO _c FROM public.companies WHERE id = _j.company_id;
  IF _c.status <> 'active' OR _c.approved_at IS NULL THEN RETURN NULL; END IF;
  _email := coalesce(nullif(btrim(_j.contact_email),''), nullif(btrim(_c.contact_email),''));
  IF _email IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.employer_job_email_reveals r
        WHERE r.user_id = _uid AND r.employer_job_id = _j.id
          AND (r.revealed_at AT TIME ZONE 'Europe/Prague')::date = _today) THEN
    INSERT INTO public.employer_job_email_reveals (employer_job_id, company_id, user_id) VALUES (_j.id, _c.id, _uid);
  END IF;
  RETURN _email;
END $$;

-- 3) Ledger of application attempts (survives withdrawal) for limits and one e-mail per offer
CREATE TABLE public.application_send_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  employer_job_id uuid NOT NULL,
  company_id uuid NOT NULL,
  application_id uuid,
  send_date date NOT NULL DEFAULT public.app_today(),
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz
);
CREATE INDEX application_send_log_user_day_idx ON public.application_send_log (user_id, send_date);
CREATE INDEX application_send_log_user_job_idx ON public.application_send_log (user_id, employer_job_id);
CREATE INDEX application_send_log_application_idx ON public.application_send_log (application_id);
CREATE INDEX application_send_log_notified_idx ON public.application_send_log (notified_at) WHERE notified_at IS NOT NULL;
GRANT SELECT ON public.application_send_log TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.application_send_log TO service_role;
ALTER TABLE public.application_send_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read application send log" ON public.application_send_log FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.job_applications_before_insert()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _j public.employer_jobs; _c public.companies; _cv public.user_cvs; _uid uuid := auth.uid();
        _today date := public.app_today(); _day integer; _company integer; _offer integer;
        _lim_day integer; _lim_company integer; _lim_offer integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  -- one application decision at a time per user: parallel requests cannot pass the limits together
  PERFORM pg_advisory_xact_lock(hashtextextended('job_apply:' || _uid::text, 0));
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _uid AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'email_not_verified';
  END IF;
  NEW.applicant_user_id := _uid;
  SELECT * INTO _j FROM public.employer_jobs WHERE id = NEW.employer_job_id;
  IF _j.id IS NULL OR _j.status <> 'published' OR _j.is_reported_hidden THEN RAISE EXCEPTION 'offer_not_open'; END IF;
  SELECT * INTO _c FROM public.companies WHERE id = _j.company_id;
  IF _c.status <> 'active' OR _c.approved_at IS NULL THEN RAISE EXCEPTION 'company_not_approved'; END IF;
  IF _c.user_id = _uid THEN RAISE EXCEPTION 'cannot_apply_to_own_offer'; END IF;
  IF NEW.method IS NULL OR NOT (NEW.method = ANY(_j.contact_options)) OR NEW.method NOT IN ('cv','message') THEN
    RAISE EXCEPTION 'method_not_accepted';
  END IF;
  NEW.company_id := _j.company_id;
  -- applicant text: plain text only, no control characters, bounded length
  NEW.note := nullif(btrim(regexp_replace(coalesce(NEW.note, ''), '[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]', '', 'g')), '');
  IF length(NEW.note) > 2000 THEN RAISE EXCEPTION 'note_too_long'; END IF;
  IF NEW.method = 'cv' THEN
    SELECT * INTO _cv FROM public.user_cvs WHERE id = NEW.cv_id AND user_id = _uid;
    IF _cv.id IS NULL THEN RAISE EXCEPTION 'cv_required'; END IF;
    NEW.cv_snapshot := to_jsonb(_cv) - 'user_id' - 'id' - 'created_at' - 'updated_at';
  ELSE
    NEW.cv_id := NULL; NEW.cv_snapshot := NULL;
    IF NEW.note IS NULL THEN RAISE EXCEPTION 'message_required'; END IF;
  END IF;

  SELECT COALESCE((SELECT value FROM public.app_limits WHERE key = 'applications.daily'), 15),
         COALESCE((SELECT value FROM public.app_limits WHERE key = 'applications.per_company.daily'), 5),
         COALESCE((SELECT value FROM public.app_limits WHERE key = 'applications.per_offer.total'), 2)
    INTO _lim_day, _lim_company, _lim_offer;
  SELECT count(*) FILTER (WHERE l.send_date = _today),
         count(*) FILTER (WHERE l.send_date = _today AND l.company_id = _j.company_id),
         count(*) FILTER (WHERE l.employer_job_id = _j.id)
    INTO _day, _company, _offer
    FROM public.application_send_log l
   WHERE l.user_id = _uid AND (l.send_date = _today OR l.employer_job_id = _j.id);
  IF _offer >= _lim_offer THEN RAISE EXCEPTION 'application_limit_offer'; END IF;
  IF _company >= _lim_company THEN RAISE EXCEPTION 'application_limit_company'; END IF;
  IF _day >= _lim_day THEN RAISE EXCEPTION 'application_limit_daily'; END IF;
  INSERT INTO public.application_send_log (user_id, employer_job_id, company_id, application_id, send_date)
  VALUES (_uid, _j.id, _j.company_id, NEW.id, _today);

  SELECT email INTO NEW.applicant_email FROM auth.users WHERE id = _uid;
  SELECT nullif(btrim(full_name),'') INTO NEW.applicant_name FROM public.profiles WHERE user_id = _uid;
  IF NEW.applicant_name IS NULL AND _cv.id IS NOT NULL THEN NEW.applicant_name := nullif(btrim(_cv.full_name),''); END IF;
  NEW.status := 'new'; NEW.gdpr_consent_at := now(); NEW.created_at := now(); NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Atomic decision whether the employer e-mail for an application may be sent (once per applicant and offer)
CREATE OR REPLACE FUNCTION public.claim_application_notification(_application_id uuid, _user uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _a public.job_applications; _j public.employer_jobs; _c public.companies; _cap integer; _sent integer; _n integer;
BEGIN
  SELECT * INTO _a FROM public.job_applications WHERE id = _application_id AND applicant_user_id = _user;
  IF _a.id IS NULL THEN RETURN 'not_found'; END IF;
  IF _a.created_at < now() - interval '10 minutes' THEN RETURN 'too_old'; END IF;
  SELECT * INTO _j FROM public.employer_jobs WHERE id = _a.employer_job_id;
  SELECT * INTO _c FROM public.companies WHERE id = _a.company_id;
  IF _j.id IS NULL OR _j.status <> 'published' OR _j.is_reported_hidden
     OR _c.id IS NULL OR _c.status <> 'active' OR _c.approved_at IS NULL THEN RETURN 'offer_not_open'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('application_email', 0));
  IF EXISTS (SELECT 1 FROM public.application_send_log l
              WHERE l.user_id = _user AND l.employer_job_id = _a.employer_job_id AND l.notified_at IS NOT NULL) THEN
    RETURN 'already_notified';
  END IF;
  SELECT COALESCE((SELECT value FROM public.app_limits WHERE key = 'email.applications.daily_total'), 200) INTO _cap;
  SELECT count(*) INTO _sent FROM public.application_send_log l
   WHERE l.notified_at IS NOT NULL AND (l.notified_at AT TIME ZONE 'Europe/Prague')::date = public.app_today();
  IF _sent >= _cap THEN RETURN 'email_cap'; END IF;
  UPDATE public.application_send_log SET notified_at = now()
   WHERE id = (SELECT l.id FROM public.application_send_log l
                WHERE l.application_id = _application_id AND l.notified_at IS NULL ORDER BY l.created_at DESC LIMIT 1);
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN CASE WHEN _n > 0 THEN 'ok' ELSE 'not_found' END;
END $$;
REVOKE ALL ON FUNCTION public.claim_application_notification(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_application_notification(uuid, uuid) TO service_role;

-- 4) Budget and limit settings: only the value may be changed, every change is recorded
CREATE TABLE public.admin_settings_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  changed_by uuid,
  actor text NOT NULL,
  setting text NOT NULL,
  old_value text,
  new_value text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_settings_log_created_idx ON public.admin_settings_log (created_at DESC);
GRANT SELECT ON public.admin_settings_log TO authenticated;
GRANT SELECT ON public.admin_settings_log TO service_role;
ALTER TABLE public.admin_settings_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read settings log" ON public.admin_settings_log FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.log_setting_change()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _actor text; _setting text; _old text; _new text;
BEGIN
  _actor := CASE WHEN _uid IS NOT NULL THEN 'admin' ELSE 'system' END;
  IF TG_TABLE_NAME = 'app_limits' THEN
    _setting := 'app_limits:' || COALESCE(NEW.key, OLD.key);
    _old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.value::text END;
    _new := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.value::text END;
  ELSIF TG_TABLE_NAME = 'ai_daily_budget' THEN
    IF TG_OP = 'INSERT' AND _uid IS NULL THEN RETURN NEW; END IF;
    _setting := 'ai_daily_budget:' || NEW.date::text;
    _old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.daily_limit_usd::text END;
    _new := NEW.daily_limit_usd::text;
  ELSE
    _setting := 'ai_gateway_state:paused';
    _old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.paused::text END;
    _new := NEW.paused::text;
  END IF;
  IF _old IS DISTINCT FROM _new THEN
    INSERT INTO public.admin_settings_log (changed_by, actor, setting, old_value, new_value)
    VALUES (_uid, _actor, _setting, _old, _new);
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE ALL ON FUNCTION public.log_setting_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER app_limits_log_change AFTER INSERT OR UPDATE OR DELETE ON public.app_limits
  FOR EACH ROW EXECUTE FUNCTION public.log_setting_change();
CREATE TRIGGER ai_daily_budget_log_change AFTER INSERT OR UPDATE OF daily_limit_usd ON public.ai_daily_budget
  FOR EACH ROW EXECUTE FUNCTION public.log_setting_change();
CREATE TRIGGER ai_gateway_state_log_change AFTER INSERT OR UPDATE OF paused ON public.ai_gateway_state
  FOR EACH ROW EXECUTE FUNCTION public.log_setting_change();

REVOKE INSERT, UPDATE, DELETE ON public.app_limits FROM authenticated, anon;
GRANT UPDATE (value) ON public.app_limits TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_daily_budget FROM authenticated, anon;
GRANT UPDATE (daily_limit_usd) ON public.ai_daily_budget TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_gateway_state FROM authenticated, anon;
GRANT UPDATE (paused, updated_at) ON public.ai_gateway_state TO authenticated;

ALTER TABLE public.app_limits ADD CONSTRAINT app_limits_value_nonnegative CHECK (value >= 0) NOT VALID;

-- Administrator sets today's AI budget through one checked, recorded path
CREATE OR REPLACE FUNCTION public.admin_set_ai_daily_limit(_limit numeric)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _limit IS NULL OR _limit <= 0 OR _limit > 100 THEN RAISE EXCEPTION 'invalid_limit'; END IF;
  INSERT INTO public.ai_daily_budget (date, daily_limit_usd) VALUES (current_date, _limit)
  ON CONFLICT (date) DO UPDATE SET daily_limit_usd = EXCLUDED.daily_limit_usd, updated_at = now();
  RETURN _limit;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_ai_daily_limit(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_ai_daily_limit(numeric) TO authenticated, service_role;