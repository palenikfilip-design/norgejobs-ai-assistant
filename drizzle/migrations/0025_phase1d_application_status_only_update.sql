REVOKE UPDATE ON public.job_applications FROM authenticated, anon;
GRANT UPDATE (status) ON public.job_applications TO authenticated;
ALTER TABLE public.job_applications ADD CONSTRAINT job_applications_status_known
  CHECK (status IN ('new','seen','shortlisted','rejected')) NOT VALID;