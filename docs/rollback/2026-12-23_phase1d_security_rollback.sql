-- Rollback for Phase 1D (migrations 0022–0025). Run as one migration. Removes no user data
-- except the two Phase 1D tables (application_send_log, admin_settings_log), which are only renamed.

-- 1) Employer access no longer tied to the employer role
CREATE OR REPLACE FUNCTION public.owns_company(_company_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.companies WHERE id = _company_id AND user_id = auth.uid()) $$;
ALTER POLICY "Owner updates own company" ON public.companies USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 2) Employer e-mail without the unlock requirement
CREATE OR REPLACE FUNCTION public.get_employer_job_contact_email(p_job_id uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _j public.employer_jobs; _c public.companies; _email text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO _j FROM public.employer_jobs WHERE id = p_job_id;
  IF _j.id IS NULL OR _j.status <> 'published' OR _j.is_reported_hidden OR NOT ('email' = ANY(_j.contact_options)) THEN RETURN NULL; END IF;
  SELECT * INTO _c FROM public.companies WHERE id = _j.company_id;
  IF _c.status <> 'active' OR _c.approved_at IS NULL THEN RETURN NULL; END IF;
  _email := coalesce(nullif(btrim(_j.contact_email),''), nullif(btrim(_c.contact_email),''));
  IF _email IS NOT NULL THEN
    INSERT INTO public.employer_job_email_reveals (employer_job_id, company_id, user_id) VALUES (_j.id, _c.id, auth.uid());
  END IF;
  RETURN _email;
END $$;

-- 3) Applications without limits, unlock requirement and send ledger
CREATE OR REPLACE FUNCTION public.job_applications_before_insert() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _j public.employer_jobs; _c public.companies; _cv public.user_cvs;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  NEW.applicant_user_id := auth.uid();
  SELECT * INTO _j FROM public.employer_jobs WHERE id = NEW.employer_job_id;
  IF _j.id IS NULL OR _j.status <> 'published' OR _j.is_reported_hidden THEN RAISE EXCEPTION 'offer_not_open'; END IF;
  SELECT * INTO _c FROM public.companies WHERE id = _j.company_id;
  IF _c.status <> 'active' OR _c.approved_at IS NULL THEN RAISE EXCEPTION 'company_not_approved'; END IF;
  IF _c.user_id = auth.uid() THEN RAISE EXCEPTION 'cannot_apply_to_own_offer'; END IF;
  IF NOT (NEW.method = ANY(_j.contact_options)) THEN RAISE EXCEPTION 'method_not_accepted'; END IF;
  NEW.company_id := _j.company_id;
  IF NEW.method = 'cv' THEN
    SELECT * INTO _cv FROM public.user_cvs WHERE id = NEW.cv_id AND user_id = auth.uid();
    IF _cv.id IS NULL THEN RAISE EXCEPTION 'cv_required'; END IF;
    NEW.cv_snapshot := to_jsonb(_cv) - 'user_id' - 'id' - 'created_at' - 'updated_at';
  ELSE
    NEW.cv_id := NULL; NEW.cv_snapshot := NULL;
    IF coalesce(btrim(NEW.note),'') = '' THEN RAISE EXCEPTION 'message_required'; END IF;
  END IF;
  SELECT email INTO NEW.applicant_email FROM auth.users WHERE id = auth.uid();
  SELECT nullif(btrim(full_name),'') INTO NEW.applicant_name FROM public.profiles WHERE user_id = auth.uid();
  IF NEW.applicant_name IS NULL AND _cv.id IS NOT NULL THEN NEW.applicant_name := nullif(btrim(_cv.full_name),''); END IF;
  NEW.status := 'new'; NEW.gdpr_consent_at := now(); NEW.created_at := now(); NEW.updated_at := now();
  RETURN NEW;
END $$;
-- notify-new-application (edge function) must be restored from git at the same time: it calls claim_application_notification.
COMMENT ON FUNCTION public.claim_application_notification(uuid, uuid) IS 'DEPRECATED: Phase 1D rolled back';
COMMENT ON FUNCTION public.get_my_applications() IS 'DEPRECATED: Phase 1D rolled back (Applications page must be restored from git too)';
COMMENT ON TABLE public.application_send_log IS 'DEPRECATED: Phase 1D rolled back';
ALTER TABLE public.job_applications DROP CONSTRAINT IF EXISTS job_applications_status_known;
GRANT UPDATE ON public.job_applications TO authenticated;

-- 4) Settings: back to table-level admin updates without the change log
DROP TRIGGER IF EXISTS app_limits_log_change ON public.app_limits;
DROP TRIGGER IF EXISTS ai_daily_budget_log_change ON public.ai_daily_budget;
DROP TRIGGER IF EXISTS ai_gateway_state_log_change ON public.ai_gateway_state;
ALTER TABLE public.app_limits DROP CONSTRAINT IF EXISTS app_limits_value_nonnegative;
GRANT UPDATE ON public.app_limits, public.ai_daily_budget, public.ai_gateway_state TO authenticated;
COMMENT ON TABLE public.admin_settings_log IS 'DEPRECATED: Phase 1D rolled back (history kept)';
COMMENT ON FUNCTION public.admin_set_ai_daily_limit(numeric) IS 'DEPRECATED: Phase 1D rolled back (AiCostsCard must be restored from git too)';
-- Limit rows applications.* and email.applications.daily_total in app_limits become unused; leave them.

-- 5) Migration 0026: chat history writable by the user again, company readable by owner without role
GRANT INSERT ON public.leslie_chat_history, public.leslie_conversations TO authenticated;
GRANT UPDATE ON public.leslie_conversations TO authenticated;
CREATE POLICY "Users insert own leslie chat" ON public.leslie_chat_history FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users insert own conversations" ON public.leslie_conversations FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
ALTER POLICY "Owner reads own company" ON public.companies USING ((auth.uid() = user_id) OR public.has_role(auth.uid(), 'admin'));
