-- Reverse of drizzle/migrations/0035_shared_offer_filters.sql and 0036_locked_card_languages_and_benefit_tags.sql.
-- No data is touched. Run STEP A, then re-run the listed earlier definitions, then STEP C.
-- STEP A
DROP FUNCTION IF EXISTS public.filter_job_ids(uuid[], jsonb);
DROP FUNCTION IF EXISTS public.catalog_filter_options();
DROP FUNCTION IF EXISTS public.search_catalog_jobs(text, integer, integer, text, jsonb);
DROP FUNCTION IF EXISTS public.catalog_candidate_ids(uuid[], text, text[], text, text[], jsonb);
-- STEP B: re-run drizzle/migrations/0033_catalog_search_short_plural_forms.sql (four-argument search_catalog_jobs), then:
--   REVOKE ALL ON FUNCTION public.search_catalog_jobs(text, integer, integer, text) FROM PUBLIC, anon;
--   GRANT EXECUTE ON FUNCTION public.search_catalog_jobs(text, integer, integer, text) TO authenticated;
-- and restore job_preview without the last "|| jsonb_build_object('languages_required', ..., 'benefit_tags', ...)" part
-- (definition as in the first statement block of 0036, minus that part).
-- STEP C
DROP FUNCTION IF EXISTS public.job_benefit_tags(jsonb, text);
DROP FUNCTION IF EXISTS public.job_required_languages(jsonb);
DROP FUNCTION IF EXISTS public.offer_filter_texts(jsonb, integer, integer);
DROP FUNCTION IF EXISTS public.job_type_kind(text);
-- Code: git restore --source=181bb33 -- src/components/CatalogSearch.tsx src/components/JobFiltersPanel.tsx src/components/QuickFilterBar.tsx
--   src/components/BlurredJobCard.tsx src/components/EnhancedJobCard.tsx src/pages/Dashboard.tsx src/hooks/useLiveMatches.ts src/lib/jobFacts.ts
--   and remove src/lib/offerFilters.ts, src/hooks/useOfferFilters.ts and their tests. Locale "filters" blocks may stay.
