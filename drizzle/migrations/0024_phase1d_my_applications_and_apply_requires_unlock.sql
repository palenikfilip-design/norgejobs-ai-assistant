CREATE OR REPLACE FUNCTION public.get_my_applications()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', a.id, 'method', a.method, 'status', a.status, 'created_at', a.created_at,
             'employer_job_id', a.employer_job_id, 'title', j.title,
             'company_name', c.name, 'company_slug', c.slug) ORDER BY a.created_at DESC)
      FROM public.job_applications a
      LEFT JOIN public.employer_jobs j ON j.id = a.employer_job_id
      LEFT JOIN public.companies c ON c.id = a.company_id
     WHERE a.applicant_user_id = _uid), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.get_my_applications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_applications() TO authenticated, service_role;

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
  -- applying is possible only for an offer the applicant has opened today (same daily ledger as everywhere)
  IF _j.public_job_id IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.job_unlocks u
        WHERE u.user_id = _uid AND u.unlock_date = _today AND u.job_id = _j.public_job_id) THEN
    RAISE EXCEPTION 'offer_not_unlocked';
  END IF;
  IF NEW.method IS NULL OR NOT (NEW.method = ANY(_j.contact_options)) OR NEW.method NOT IN ('cv','message') THEN
    RAISE EXCEPTION 'method_not_accepted';
  END IF;
  NEW.company_id := _j.company_id;
  -- applicant text: plain text only, no control characters, no blank-only text, bounded length
  NEW.note := nullif(regexp_replace(
                regexp_replace(coalesce(NEW.note, ''), '[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]', '', 'g'),
                '^\s+|\s+$', '', 'g'), '');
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