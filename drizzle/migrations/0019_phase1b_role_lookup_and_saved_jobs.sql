-- A signed-in caller may ask only about their own roles; admins and server-side callers about anyone's.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
     AND (
       auth.uid() IS NULL
       OR _user_id = auth.uid()
       OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
     );
$$;

-- Editing saved jobs needs Premium, like saving them.
DROP POLICY IF EXISTS "Users update own prefs" ON public.job_preferences;
CREATE POLICY "Users update own prefs" ON public.job_preferences FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT public.my_premium()));

DROP POLICY IF EXISTS "Users update own snapshots" ON public.job_snapshots;
CREATE POLICY "Users update own snapshots" ON public.job_snapshots FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT public.my_premium()));