-- DO NOT RUN without explicit approval. This restores the pre-1F risks.
-- Apply only through a NEW Lovable Cloud migration. Never delete migration files.
-- No DROP TABLE/COLUMN and no user-data deletion; keep reservation history.
GRANT SELECT ON public.employer_job_email_reveals TO authenticated;
GRANT INSERT ON public.chat_extractions TO authenticated;
CREATE POLICY "Users insert own extractions" ON public.chat_extractions FOR INSERT TO authenticated WITH CHECK (auth.uid()=user_id);
DROP POLICY IF EXISTS "Admins read their private chat" ON public.archiles_chat_history;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.archiles_chat_history TO authenticated;
CREATE POLICY "Admins manage archiles chat history" ON public.archiles_chat_history FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
GRANT INSERT ON public.archiles_autonomy_log TO authenticated;
CREATE POLICY "Admins insert autonomy log" ON public.archiles_autonomy_log FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.ai_user_begin(_user uuid, _kind text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _tier text; _limit integer; _lease integer; _row public.ai_user_usage; _today date := public.app_today();
BEGIN
  IF _user IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'unknown_user'); END IF;
  _tier := CASE WHEN public.job_full_access(_user) THEN 'premium' ELSE 'free' END;
  SELECT value INTO _limit FROM public.app_limits WHERE key = format('ai.%s.%s.daily', _tier, _kind);
  IF _limit IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'unknown_kind'); END IF;
  SELECT COALESCE((SELECT value FROM public.app_limits WHERE key = 'ai.inflight_seconds'), 90) INTO _lease;
  INSERT INTO public.ai_user_usage (user_id, usage_date, kind) VALUES (_user, _today, _kind) ON CONFLICT DO NOTHING;
  SELECT * INTO _row FROM public.ai_user_usage WHERE user_id = _user AND usage_date = _today AND kind = _kind FOR UPDATE;
  IF _row.inflight_until IS NOT NULL AND _row.inflight_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'busy', 'tier', _tier,
      'retry_after', ceil(extract(epoch FROM _row.inflight_until - now()))::integer);
  END IF;
  IF _row.used >= _limit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'limit', 'used', _row.used, 'limit', _limit, 'tier', _tier);
  END IF;
  UPDATE public.ai_user_usage SET used = used + 1, inflight_until = now() + make_interval(secs => _lease), updated_at = now()
   WHERE user_id = _user AND usage_date = _today AND kind = _kind;
  RETURN jsonb_build_object('ok', true, 'used', _row.used + 1, 'limit', _limit, 'tier', _tier);
END $$;

CREATE OR REPLACE FUNCTION public.ai_user_end(_user uuid, _kind text, _refund boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.ai_user_usage
     SET inflight_until = NULL,
         used = GREATEST(used - CASE WHEN _refund THEN 1 ELSE 0 END, 0),
         updated_at = now()
   WHERE user_id = _user AND kind = _kind AND inflight_until IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.job_reports_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.employer_job_id IS NULL THEN RETURN NEW; END IF;
  PERFORM set_config('app.leslie_privileged','on',true);
  UPDATE public.employer_jobs ej SET
    reports_count = ej.reports_count + 1,
    is_reported_hidden = ej.is_reported_hidden OR (ej.reports_count + 1 >= 2 AND
      (SELECT trust_level FROM public.companies c WHERE c.id = ej.company_id) = 'new')
  WHERE ej.id = NEW.employer_job_id;
  PERFORM set_config('app.leslie_privileged','off',true);
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.ai_user_begin(uuid,text) IS 'Pre-1F compatibility restored by approved rollback';
COMMENT ON FUNCTION public.ai_user_end(uuid,text,boolean) IS 'Pre-1F compatibility restored by approved rollback';
-- Retain new reservation functions/table and active_reservation_id to avoid data loss.
-- The application is restored selectively only AFTER this migration succeeds.
