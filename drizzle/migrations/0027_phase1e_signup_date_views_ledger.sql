-- 1) Profile identity and creation time are fixed by the server
CREATE OR REPLACE FUNCTION public.profiles_pin_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.user_id := OLD.user_id;
    NEW.created_at := OLD.created_at;
  ELSE
    NEW.created_at := now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.profiles_pin_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_pin_identity ON public.profiles;
CREATE TRIGGER profiles_pin_identity BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_pin_identity();

-- 2) Signup figures for administrators come from the account creation time kept by the auth system
CREATE OR REPLACE FUNCTION public.admin_signup_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _today timestamptz := (public.app_today()::timestamp AT TIME ZONE 'Europe/Prague'); _out jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'total', count(*),
    'today', count(*) FILTER (WHERE u.created_at >= _today),
    'week', count(*) FILTER (WHERE u.created_at >= now() - interval '7 days'),
    'cohort', COALESCE(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'created_at', u.created_at))
                FILTER (WHERE u.created_at >= now() - interval '14 days' AND u.created_at < now() - interval '7 days'), '[]'::jsonb))
    INTO _out
    FROM public.profiles p JOIN auth.users u ON u.id = p.user_id;
  RETURN _out;
END $$;
REVOKE ALL ON FUNCTION public.admin_signup_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_signup_stats() TO authenticated, service_role;

-- 3) Job views are written only by the server
DROP POLICY IF EXISTS "Users insert own job views" ON public.job_views;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.job_views FROM PUBLIC, anon, authenticated;
ALTER TABLE public.job_views ALTER COLUMN view_date SET DEFAULT public.app_today();

CREATE OR REPLACE FUNCTION public.register_job_view(p_job_url text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := public.app_today();
  v_id uuid; v_company uuid; v_count integer; v_rows integer := 0;
BEGIN
  IF v_uid IS NULL OR p_job_url IS NULL OR length(p_job_url) > 2048 THEN RETURN 0; END IF;

  SELECT j.id, j.company_id, j.view_count INTO v_id, v_company, v_count
    FROM public.public_jobs j WHERE j.url = p_job_url AND j.is_active;
  IF v_id IS NULL THEN RETURN 0; END IF;

  -- a view counts only for an offer this user really opened today (the daily unlock ledger)
  IF NOT EXISTS (SELECT 1 FROM public.job_unlocks u
                  WHERE u.user_id = v_uid AND u.job_id = v_id AND u.unlock_date = v_today) THEN
    RETURN 0;
  END IF;

  -- a company never raises the count of its own offer
  IF v_company IS NOT NULL AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = v_company AND c.user_id = v_uid) THEN
    RETURN COALESCE(v_count, 0);
  END IF;

  INSERT INTO public.job_views (job_url, user_id, view_date)
  VALUES (p_job_url, v_uid, v_today)
  ON CONFLICT (job_url, user_id, view_date) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    UPDATE public.public_jobs SET view_count = view_count + 1 WHERE id = v_id RETURNING view_count INTO v_count;
  END IF;
  RETURN COALESCE(v_count, 0);
END $$;
REVOKE ALL ON FUNCTION public.register_job_view(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_job_view(text) TO authenticated, service_role;