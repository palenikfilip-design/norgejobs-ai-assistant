import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, MapPin, Banknote, ExternalLink, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CATALOG_PAGE_SIZE, CATALOG_QUERY_MAX, catalogPageNumber, catalogQueryText, occupationLabel, parseCatalogPage, type CatalogJob } from "@/lib/catalogSearch";
import { catalogFiltersFromParams, catalogFiltersToParams, offerFilterRequest, type CatalogFilterState } from "@/lib/offerFilters";
import { useOfferFilterOptions } from "@/hooks/useOfferFilters";
import QuickFilterBar from "@/components/QuickFilterBar";
import JobFiltersPanel from "@/components/JobFiltersPanel";
import { toUserAccess, type UserAccess } from "@/hooks/useUserAccess";
import { usePayReference } from "@/hooks/usePayReference";
import { buildPayLine } from "@/lib/jobPay";
import { jobTags, placeLine } from "@/lib/jobFacts";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import BlurredJobCard from "@/components/BlurredJobCard";
import JobActionBar from "@/components/JobActionBar";
import ReportJobButton from "@/components/ReportJobButton";
import { employerSlugFromUrl } from "@/lib/employerJobs";
import { registerJobView } from "@/utils/jobViews";

function OpenCatalogCard({ job }: { job: CatalogJob }) {
  const { t, i18n } = useTranslation();
  const ref = usePayReference();
  const c = job.catalog;
  const pay = buildPayLine({
    pay: c?.pay, targetCurrency: ref.targetCurrency, rateDates: ref.rateDates, language: i18n.language, salaryText: c?.salary, salaryMin: c?.salary_min, salaryMax: c?.salary_max, currency: c?.currency,
    country: job.country, category: c?.display_category, ratesCzk: ref.ratesCzk, minimumWages: ref.minimumWages });
  const tags = c ? jobTags({ beginnerFriendly: c.beginner_friendly, englishOk: c.english_ok, accommodation: c.accommodation, languages: c.languages_required, benefitTags: c.benefit_tags,
    seasonKind: c.season_kind, seasonYears: c.season_years }, i18n.language.startsWith("en") ? "en" : "cs") : [];
  const url = job.sourceUrl;
  const safeUrl = url && (employerSlugFromUrl(url) || /^https?:\/\//i.test(url)) ? url : null;
  return <article className="bg-card rounded-xl border border-border shadow-sm p-5" data-testid="open-catalog-card">
    <h3 className="font-semibold text-foreground text-lg leading-tight">{job.title}</h3>
    <p className="text-muted-foreground text-sm mt-1">{job.company}</p>
    <p className="flex items-center gap-1 text-sm text-muted-foreground my-3"><MapPin className="w-3.5 h-3.5" />{placeLine(job.city, job.country)}</p>
    <div className="bg-secondary/50 rounded-lg p-3 mb-3 flex items-center gap-1.5" data-testid="pay-line">
      <Banknote className="w-4 h-4 text-accent" /><span className="font-semibold text-sm">{pay.text}</span>

    </div>
    {pay.conversion && <p className="text-xs text-muted-foreground mb-3">{pay.conversion}</p>}
    {pay.note && <p className="text-xs text-muted-foreground mb-3" role="note">{pay.note}</p>}
    <div className="flex flex-wrap gap-1.5 mb-3">{tags.map(tag => <span key={tag} className="text-xs px-2 py-1 rounded-full bg-secondary text-secondary-foreground border border-border">{tag}</span>)}</div>
    {job.description && <p className="text-sm text-foreground/80 whitespace-pre-wrap mb-3">{job.description}</p>}
    <div className="flex flex-wrap gap-2">
      {safeUrl && <Button variant="outline" size="sm" asChild><a href={safeUrl} target="_blank" rel="noopener noreferrer" onClick={() => void registerJobView(safeUrl)}><ExternalLink className="w-3 h-3 mr-1" />{t("catalog.original")}</a></Button>}
      <JobActionBar job={job} />
      {job.catalogJobId && <ReportJobButton jobId={job.catalogJobId} />}
    </div>
  </article>;
}

interface Props {
  userId: string | null; access: UserAccess; remainingViews: number;
  applyAccess: (next: UserAccess | null) => void;
  reloadAccess: () => Promise<void>;
  useFreedUnlock: () => Promise<boolean>;
}

export default function CatalogSearch({ userId, access, remainingViews, applyAccess, reloadAccess, useFreedUnlock }: Props) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const country = params.get("catalogCountry") || null;
  const text = catalogQueryText(params.get("catalogQuery"));
  const [draft, setDraft] = useState(text ?? "");
  useEffect(() => { setDraft(text ?? ""); }, [text]);
  const page = catalogPageNumber(params.get("catalogPage"));
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const client = useQueryClient();
  // Filters live in the address; typing is held briefly so each keystroke is not a search.
  const applied = useMemo(() => catalogFiltersFromParams(params), [params]);
  const appliedKey = JSON.stringify(applied);
  const [draftFilters, setDraftFilters] = useState<CatalogFilterState>(applied);
  const committed = useRef(appliedKey);
  useEffect(() => {
    if (appliedKey !== committed.current) { committed.current = appliedKey; setDraftFilters(JSON.parse(appliedKey)); }
  }, [appliedKey]);
  useEffect(() => {
    if (JSON.stringify(draftFilters) === committed.current) return;
    const id = setTimeout(() => {
      setParams(prev => {
        const next = catalogFiltersToParams(prev, draftFilters);
        committed.current = JSON.stringify(catalogFiltersFromParams(next));
        return next;
      });
    }, 400);
    return () => clearTimeout(id);
  }, [draftFilters, setParams]);
  const request = useMemo(() => offerFilterRequest(applied.filters, applied.quick), [appliedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const filterKey = request.kind === "server" ? JSON.stringify(request.payload) : request.kind;
  const options = useOfferFilterOptions(userId, i18n.language || "cs");
  const query = useQuery({
    queryKey: ["manual-catalog", userId, country, text, filterKey, page], enabled: !!userId && request.kind !== "impossible", retry: false, staleTime: 0,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("search_catalog_jobs", { p_country: country, p_query: text, p_limit: CATALOG_PAGE_SIZE, p_offset: (page - 1) * CATALOG_PAGE_SIZE,
        p_filters: request.kind === "server" ? request.payload as never : null }).abortSignal(signal);
      if (error) throw error;
      return parseCatalogPage(data);
    },
  });
  useEffect(() => { if (query.data) void reloadAccess(); }, [query.data, reloadAccess]);
  const change = (key: string, value: string) => setParams(prev => {
    const next = new URLSearchParams(prev);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "catalogPage") next.set("catalogPage", "1");
    return next;
  });
  const unlock = async (id: string | null, bonus = false) => {
    if (!id || unlocking) return;
    setUnlocking(id);
    try {
      if (bonus && !await useFreedUnlock()) return;
      const { data, error } = await supabase.rpc("unlock_job", { p_job_id: id });
      if (error) throw error;
      const result = data as { status?: string; access?: unknown };
      if (result.access) applyAccess(toUserAccess(result.access));
      if (result.status !== "ok") {
        toast({ title: t(result.status === "limit_reached" ? "dashboard.unlockLimitTitle" : result.status === "rate_limited" ? "dashboard.unlockRateTitle" : "dashboard.unlockFailed") });
      }
      await client.invalidateQueries({ queryKey: ["manual-catalog", userId] });
    } catch {
      toast({ title: t("dashboard.unlockFailed"), variant: "destructive" });
    } finally { setUnlocking(null); void reloadAccess(); }
  };
  const total = query.data?.total;
  const seen = query.data?.interpretation;
  const understood = seen ? [
    ...seen.countries.map(name => t("catalog.understoodCountry", { name })),
    ...seen.occupations.map(o => t("catalog.understoodOccupation", { name: occupationLabel(o, i18n.language) })),
    ...seen.terms.map(term => t("catalog.understoodText", { term })),
  ] : [];
  const countryConflict = !!country && !!seen && seen.countries.length > 0 && !seen.countries.includes(country);
  const pages = total === undefined ? 0 : Math.ceil(total / CATALOG_PAGE_SIZE);
  return <section aria-label={t("catalog.allOffers")}>
    <div className="bg-card rounded-xl p-5 border border-border shadow-sm mb-6">
      <h1 className="text-xl font-bold mb-2">{t("catalog.allOffers")}</h1>
      <p className="text-sm text-muted-foreground mb-4">{t("catalog.hint")}</p>
      <form role="search" className="flex flex-col sm:flex-row gap-2 mb-2" onSubmit={e => { e.preventDefault(); change("catalogQuery", catalogQueryText(draft) ?? ""); }}>
        <Input type="search" value={draft} onChange={e => setDraft(e.target.value)} maxLength={CATALOG_QUERY_MAX} className="flex-1"
          aria-label={t("catalog.queryLabel")} aria-describedby="catalog-query-help" placeholder={t("catalog.queryPlaceholder")} />
        <Button type="submit"><Search className="w-4 h-4 mr-1" />{t("catalog.search")}</Button>
        {text && <Button type="button" variant="outline" onClick={() => change("catalogQuery", "")}>{t("catalog.clear")}</Button>}
      </form>
      <p id="catalog-query-help" className="text-xs text-muted-foreground mb-4">{t("catalog.queryHelp")}</p>
      <Select value={country ?? "all"} onValueChange={value => change("catalogCountry", value === "all" ? "" : value)}>
        <SelectTrigger className="w-full sm:w-64" aria-label={t("catalog.country")}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">{t("catalog.allCountries")}</SelectItem>
          {Array.from(new Set([...(query.data?.countries ?? []), ...(country ? [country] : [])])).sort().map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
        </SelectContent>
      </Select>
      {!access.isPremium && <p className="text-xs text-muted-foreground mt-3">{t("catalog.unlocks", { count: remainingViews })}</p>}
    </div>
    <QuickFilterBar hideCountries filters={draftFilters.quick} onChange={quick => setDraftFilters(d => ({ ...d, quick }))}
      availableCountries={[]} availableCategories={options.categories} />
    <JobFiltersPanel variant="catalog" filters={draftFilters.filters} onFiltersChange={filters => setDraftFilters(d => ({ ...d, filters }))}
      onSearch={() => undefined} totalResults={0} totalJobsCount={0} professionOptions={options.professions} />
    {request.kind === "impossible" && <p role="status" className="text-center text-muted-foreground py-12">{t("filters.emptyCatalog")}</p>}
    {query.isFetching ? <p role="status" className="text-muted-foreground py-8 flex items-center justify-center gap-2"><Loader2 className="w-5 h-5 animate-spin" />{t("catalog.loading")}</p>
      : query.isError ? <div role="alert" className="text-center py-8"><p>{t("catalog.error")}</p><Button variant="outline" className="mt-3" onClick={() => void query.refetch()}>{t("catalog.retry")}</Button></div>
      : query.data && <>
        <p role="status" data-testid="catalog-count" className="text-sm text-muted-foreground mb-4">{t("catalog.count", { total: query.data.total.toLocaleString(), from: query.data.jobs.length ? (page - 1) * CATALOG_PAGE_SIZE + 1 : 0, to: query.data.jobs.length ? (page - 1) * CATALOG_PAGE_SIZE + query.data.jobs.length : 0 })}</p>
        {understood.length > 0 && <p data-testid="catalog-understood" className="text-sm text-foreground mb-2">{t("catalog.understood")} {understood.join(" · ")}</p>}
        {countryConflict && <p role="note" className="text-sm text-muted-foreground mb-2">{t("catalog.countryConflict")}</p>}
        {total === 0 ? <p className="text-center text-muted-foreground py-12">{t(request.kind === "server" ? "filters.emptyCatalog" : text ? "catalog.emptyQuery" : "catalog.empty")}</p> : <>
          {query.data.jobs.length === 0 && <p className="text-muted-foreground py-8">{t("catalog.pageEmpty")}</p>}
          <div className="grid gap-4 md:grid-cols-2">{query.data.jobs.map((job, index) => job.locked ? <BlurredJobCard key={job.id} job={job} index={index} showMatch={false}
            remainingUnlocks={access.isPremium ? 1 : remainingViews} unlocking={unlocking === job.catalogJobId} canUnlock={!!job.catalogJobId}
            onUnlock={() => void unlock(job.catalogJobId)} freeUnlocksAvailable={access.freeUnlocksAvailable} onUnlockWithFree={() => void unlock(job.catalogJobId, true)} /> : <OpenCatalogCard key={job.id} job={job} />)}</div>
          <nav aria-label={t("catalog.pagination")} className="flex flex-wrap items-center justify-center gap-3 my-6">
            <Button variant="outline" disabled={page <= 1} onClick={() => change("catalogPage", String(page - 1))}>{t("catalog.previous")}</Button>
            <span className="text-sm">{t("catalog.page", { page, pages })}</span>
            <Button variant="outline" disabled={page >= pages} onClick={() => change("catalogPage", String(page + 1))}>{t("catalog.next")}</Button>
            {page > pages && <Button variant="outline" onClick={() => change("catalogPage", "1")}>{t("catalog.first")}</Button>}
          </nav>
        </>}
      </>}
  </section>;
}