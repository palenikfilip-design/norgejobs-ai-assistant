DROP POLICY "Admins read the search dictionary" ON public.search_terms;
CREATE POLICY "Admins read the search dictionary" ON public.search_terms FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));