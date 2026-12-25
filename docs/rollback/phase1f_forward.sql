-- Phase 1F additive security changes. No user data or visual changes.
REVOKE ALL ON public.employer_job_email_reveals FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.get_employer_email_reveal_count(p_job_id uuid)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _company uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
  SELECT company_id INTO _company FROM public.employer_jobs WHERE id=p_job_id;
  IF _company IS NULL OR NOT (public.owns_company(_company) OR public.has_role((select auth.uid()),'admin')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
  END IF;
  RETURN (SELECT count(*) FROM public.employer_job_email_reveals WHERE employer_job_id=p_job_id);
END $$;
REVOKE ALL ON FUNCTION public.get_employer_email_reveal_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_employer_email_reveal_count(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users insert own extractions" ON public.chat_extractions;
REVOKE INSERT, UPDATE, DELETE ON public.chat_extractions FROM anon, authenticated;
GRANT ALL ON public.chat_extractions TO service_role;

DROP POLICY IF EXISTS "Admins manage archiles chat history" ON public.archiles_chat_history;
REVOKE ALL ON public.archiles_chat_history FROM anon, authenticated;
GRANT SELECT ON public.archiles_chat_history TO authenticated;
GRANT ALL ON public.archiles_chat_history TO service_role;
CREATE POLICY "Admins read their private chat" ON public.archiles_chat_history FOR SELECT TO authenticated
USING (admin_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'admin')));
CREATE INDEX IF NOT EXISTS archiles_chat_history_admin_created_idx ON public.archiles_chat_history(admin_id,created_at);

DROP POLICY IF EXISTS "Admins insert autonomy log" ON public.archiles_autonomy_log;
REVOKE INSERT, UPDATE, DELETE ON public.archiles_autonomy_log FROM anon, authenticated;
GRANT ALL ON public.archiles_autonomy_log TO service_role;

CREATE OR REPLACE FUNCTION public.job_reports_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.employer_job_id IS NULL THEN RETURN NEW; END IF;
  PERFORM set_config('app.leslie_privileged','on',true);
  -- The existing admin review queue reads reports_count. Reports NEVER hide offers.
  UPDATE public.employer_jobs SET reports_count=reports_count+1 WHERE id=NEW.employer_job_id;
  PERFORM set_config('app.leslie_privileged','off',true);
  RETURN NEW;
END $$;

ALTER TABLE public.ai_user_usage ADD COLUMN IF NOT EXISTS active_reservation_id uuid;
CREATE TABLE public.ai_user_reservations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  kind text NOT NULL,
  usage_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  refunded boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.ai_user_reservations TO service_role;
REVOKE ALL ON public.ai_user_reservations FROM anon, authenticated;
ALTER TABLE public.ai_user_reservations ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_user_reservations_user_day_idx ON public.ai_user_reservations(user_id,usage_date,kind);
CREATE INDEX IF NOT EXISTS ai_user_usage_user_kind_idx ON public.ai_user_usage(user_id,kind);

CREATE OR REPLACE FUNCTION public.ai_user_reserve(_user uuid,_kind text,_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _tier text; _limit integer; _lease integer; _row public.ai_user_usage; _today date:=public.app_today();
BEGIN
  IF _user IS NULL OR _request IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_kind,0));
  IF EXISTS(SELECT 1 FROM public.ai_user_reservations WHERE id=_request) THEN
    RETURN jsonb_build_object('ok',false,'reason','duplicate');
  END IF;
  _tier:=CASE WHEN public.job_full_access(_user) THEN 'premium' ELSE 'free' END;
  SELECT value INTO _limit FROM public.app_limits WHERE key=format('ai.%s.%s.daily',_tier,_kind);
  IF _limit IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unknown_kind'); END IF;
  SELECT coalesce((SELECT value FROM public.app_limits WHERE key='ai.inflight_seconds'),90) INTO _lease;
  IF EXISTS(SELECT 1 FROM public.ai_user_usage WHERE user_id=_user AND kind=_kind AND inflight_until>now()) THEN
    RETURN jsonb_build_object('ok',false,'reason','busy','tier',_tier);
  END IF;
  INSERT INTO public.ai_user_usage(user_id,usage_date,kind) VALUES(_user,_today,_kind) ON CONFLICT DO NOTHING;
  SELECT * INTO _row FROM public.ai_user_usage WHERE user_id=_user AND usage_date=_today AND kind=_kind FOR UPDATE;
  IF _row.used>=_limit THEN RETURN jsonb_build_object('ok',false,'reason','limit','used',_row.used,'limit',_limit,'tier',_tier); END IF;
  INSERT INTO public.ai_user_reservations(id,user_id,kind,usage_date) VALUES(_request,_user,_kind,_today);
  UPDATE public.ai_user_usage SET used=used+1,inflight_until=now()+make_interval(secs=>_lease),active_reservation_id=_request,updated_at=now()
  WHERE user_id=_user AND usage_date=_today AND kind=_kind;
  RETURN jsonb_build_object('ok',true,'request_id',_request,'usage_date',_today,'used',_row.used+1,'limit',_limit,'tier',_tier);
END $$;

CREATE OR REPLACE FUNCTION public.ai_user_release(_user uuid,_kind text,_request uuid,_day date,_refund boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF _user IS NULL OR _request IS NULL OR _day IS NULL OR _refund IS NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text||':'||_kind,0));
  UPDATE public.ai_user_reservations SET ended_at=now(),refunded=_refund
  WHERE id=_request AND user_id=_user AND kind=_kind AND usage_date=_day AND ended_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.ai_user_usage SET used=greatest(used-CASE WHEN _refund THEN 1 ELSE 0 END,0),
    inflight_until=CASE WHEN active_reservation_id=_request THEN NULL ELSE inflight_until END,
    active_reservation_id=CASE WHEN active_reservation_id=_request THEN NULL ELSE active_reservation_id END,
    updated_at=now()
  WHERE user_id=_user AND kind=_kind AND usage_date=_day;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.ai_user_reserve(uuid,text,uuid),public.ai_user_release(uuid,text,uuid,date,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_user_reserve(uuid,text,uuid),public.ai_user_release(uuid,text,uuid,date,boolean) TO service_role;
-- Old deployed callers fail closed during the function rollout. They cannot release newer leases.
CREATE OR REPLACE FUNCTION public.ai_user_begin(_user uuid,_kind text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
SELECT jsonb_build_object('ok',false,'reason','reservation_upgrade_required'); $$;
CREATE OR REPLACE FUNCTION public.ai_user_end(_user uuid,_kind text,_refund boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN; END $$;
COMMENT ON FUNCTION public.ai_user_begin(uuid,text) IS 'DEPRECATED: replaced by request-bound ai_user_reserve';
COMMENT ON FUNCTION public.ai_user_end(uuid,text,boolean) IS 'DEPRECATED: replaced by idempotent ai_user_release';
