import { defaultFilters, type JobFilters } from "@/types/jobFilters";
import { QUICK_FACETS, type QuickFacet } from "@/lib/jobFacts";
import { PAY_CURRENCIES } from "@/lib/jobPay";

/** Compact filters above the list. Kept here so both search modes share one shape. */
export interface QuickFilters {
  countries: string[];
  categories: string[];
  /** "all" | "seasonal" | "permanent" */
  type: "all" | "seasonal" | "permanent";
  facets: QuickFacet[];
}
export const defaultQuickFilters: QuickFilters = { countries: [], categories: [], type: "all", facets: [] };

/**
 * What the server evaluates. Every field reads only what a locked card already shows,
 * so the same request is safe for recommended results and for the whole catalog.
 */
export interface OfferFilterPayload {
  countries?: string[];
  categories?: string[];
  kind?: "seasonal" | "permanent";
  facets?: QuickFacet[];
  job_type?: "full_time" | "part_time" | "remote";
  region?: string;
  /** Original-unit amount in the explicitly chosen currency. */
  pay_unit?: "hour" | "month" | "year";
  pay_currency?: string;
  pay_unknown?: boolean;
  pay_min?: number;
  pay_max?: number;
  professions?: string[];
  /** ISO codes: the offer documents its language requirements and these cover all of them. */
  languages?: string[];
  /** Every listed general benefit is documented on the offer. */
  benefits?: string[];
}
export type OfferFilterRequest =
  | { kind: "none" }
  /** The chosen filters contradict each other: nothing can match, no request needed. */
  | { kind: "impossible" }
  | { kind: "server"; payload: OfferFilterPayload };

/** Panel language choices → the ISO codes the catalog documents. A language without a code cannot be filtered. */
export const LANGUAGE_CODES: Record<string, string> = {
  english: "en", german: "de", norwegian: "no", swedish: "sv", danish: "da", french: "fr", polish: "pl", czech: "cs", slovak: "sk", hungarian: "hu",
};
/** General benefit tags the server derives from documented benefits. */
export const FILTERABLE_BONUSES = ["accommodation", "food", "company_car", "travel_allowance", "health_insurance", "training", "relocation_support", "performance_bonus", "remote_work", "flexible_hours"];

const JOB_TYPES: Record<string, OfferFilterPayload["job_type"]> = { "full-time": "full_time", "part-time": "part_time", remote: "remote" };
const ID = /^[a-z][a-z_]{0,59}$/;
const payAmount = (value: number | undefined): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(1_000_000, value) : undefined;

export function offerFilterRequest(filters: JobFilters, quick: QuickFilters): OfferFilterRequest {
  const payload: OfferFilterPayload = {};
  // Both country controls must agree, as before.
  const a = quick.countries.map(c => c.trim()).filter(Boolean);
  const b = filters.countries.map(c => c.trim()).filter(Boolean);
  if (a.length && b.length) {
    const wanted = new Set(b.map(c => c.toLowerCase()));
    const both = a.filter(c => wanted.has(c.toLowerCase()));
    if (both.length === 0) return { kind: "impossible" };
    payload.countries = both;
  } else if (a.length || b.length) payload.countries = a.length ? a : b;

  const categories = quick.categories.filter(c => ID.test(c));
  if (categories.length) payload.categories = categories;

  const jobType = (filters.jobType || "").toLowerCase();
  const kind = quick.type !== "all" ? quick.type : undefined;
  if (jobType === "seasonal") {
    if (kind === "permanent") return { kind: "impossible" };
    payload.kind = "seasonal";
  } else if (kind) payload.kind = kind;
  if (JOB_TYPES[jobType]) payload.job_type = JOB_TYPES[jobType];

  const facets = new Set<QuickFacet>(quick.facets.filter(f => QUICK_FACETS.includes(f)));
  if (facets.size) payload.facets = QUICK_FACETS.filter(f => facets.has(f));

  const region = filters.location.replace(/\s+/g, " ").trim().slice(0, 80);
  if (region) payload.region = region;
  const min = payAmount(filters.salaryMin);
  const max = payAmount(filters.salaryMax);
  if (min !== undefined) payload.pay_min = min;
  if (max !== undefined) payload.pay_max = max;
  if (min !== undefined || max !== undefined) {
    payload.pay_unit = filters.salaryType === "hourly" ? "hour" : filters.salaryType === "yearly" ? "year" : "month";
    payload.pay_currency = filters.salaryCurrency ?? "EUR";
    payload.pay_unknown = filters.includeUnknownSalary === true;
  }
  if (min !== undefined && max !== undefined && min > max) return { kind: "impossible" };

  const professions = filters.professionCategories.filter(p => ID.test(p)).slice(0, 10);
  if (professions.length) payload.professions = professions;

  const languages = [...new Set(filters.languages.flatMap(l => LANGUAGE_CODES[l.language] ? [LANGUAGE_CODES[l.language]] : []))].sort();
  if (languages.length) payload.languages = languages;
  const benefits = FILTERABLE_BONUSES.filter(b => filters.bonuses.includes(b));
  if (benefits.length) payload.benefits = benefits;

  return Object.keys(payload).length ? { kind: "server", payload } : { kind: "none" };
}

// ---- Whole-catalog filters live in the URL, independent of recommended results. ----
const P = {
  categories: "catalogCategory", kind: "catalogKind", facets: "catalogFacets", jobType: "catalogJobType",
  region: "catalogRegion", payMin: "catalogPayMin", payMax: "catalogPayMax", payUnit: "catalogPayUnit", professions: "catalogProfession",
  languages: "catalogLanguage", bonuses: "catalogBenefit", payCurrency: "catalogPayCurrency", payUnknown: "catalogPayUnknown",
} as const;
const list = (v: string | null) => (v ?? "").split(",").map(s => s.trim()).filter(Boolean);
const amount = (v: string | null): number | undefined => {
  const n = Number(v);
  return v && Number.isFinite(n) && n > 0 && n <= 1_000_000 ? n : undefined;
};
const PANEL_JOB_TYPES = ["Full-time", "Part-time", "Seasonal", "Remote"];

export interface CatalogFilterState { filters: JobFilters; quick: QuickFilters }

export function catalogFiltersFromParams(params: URLSearchParams): CatalogFilterState {
  const kind = params.get(P.kind);
  const jobType = params.get(P.jobType) ?? "";
  return {
    quick: {
      countries: [],
      categories: list(params.get(P.categories)).filter(c => ID.test(c)),
      type: kind === "seasonal" || kind === "permanent" ? kind : "all",
      facets: QUICK_FACETS.filter(f => list(params.get(P.facets)).includes(f)),
    },
    filters: {
      ...defaultFilters,
      jobType: PANEL_JOB_TYPES.includes(jobType) ? jobType : "",
      location: (params.get(P.region) ?? "").slice(0, 80),
      salaryMin: amount(params.get(P.payMin)),
      salaryMax: amount(params.get(P.payMax)),
      salaryType: params.get(P.payUnit) === "hourly" ? "hourly" : params.get(P.payUnit) === "yearly" ? "yearly" : "monthly",
      ...(PAY_CURRENCIES.includes((params.get(P.payCurrency) ?? params.get("payCurrency")) as typeof PAY_CURRENCIES[number]) ? { salaryCurrency: (params.get(P.payCurrency) ?? params.get("payCurrency"))! } : {}),
      ...(params.get(P.payUnknown) === "1" ? { includeUnknownSalary: true } : {}),
      professionCategories: list(params.get(P.professions)).filter(p => ID.test(p)).slice(0, 10),
      // The catalog documents no level, so the address keeps the language only.
      languages: [...new Set(list(params.get(P.languages)).filter(l => LANGUAGE_CODES[l]))].map(language => ({ language, level: "" })),
      bonuses: FILTERABLE_BONUSES.filter(b => list(params.get(P.bonuses)).includes(b)),
    },
  };
}

/** Writes the filters into a copy of the current address and returns to the first page. */
export function catalogFiltersToParams(prev: URLSearchParams, { filters, quick }: CatalogFilterState): URLSearchParams {
  const next = new URLSearchParams(prev);
  const put = (key: string, value: string) => { if (value) next.set(key, value); else next.delete(key); };
  put(P.categories, quick.categories.join(","));
  put(P.kind, quick.type === "all" ? "" : quick.type);
  put(P.facets, quick.facets.join(","));
  put(P.jobType, PANEL_JOB_TYPES.includes(filters.jobType) ? filters.jobType : "");
  put(P.region, filters.location);
  put(P.payMin, filters.salaryMin ? String(filters.salaryMin) : "");
  put(P.payMax, filters.salaryMax ? String(filters.salaryMax) : "");
  put(P.payUnit, filters.salaryType !== "monthly" && (filters.salaryMin || filters.salaryMax) ? filters.salaryType : "");
  put(P.payCurrency, filters.salaryCurrency && filters.salaryCurrency !== "EUR" ? filters.salaryCurrency : "");
  put(P.payUnknown, filters.includeUnknownSalary ? "1" : "");
  if (filters.salaryCurrency) next.set("payCurrency",filters.salaryCurrency);
  put(P.professions, filters.professionCategories.join(","));
  put(P.languages, filters.languages.map(l => l.language).filter(l => LANGUAGE_CODES[l]).join(","));
  put(P.bonuses, filters.bonuses.filter(b => FILTERABLE_BONUSES.includes(b)).join(","));
  next.set("catalogPage", "1");
  return next;
}
