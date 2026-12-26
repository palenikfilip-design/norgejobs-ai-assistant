import { liveMatchToJob, matchFromServer, type LiveJob } from "@/hooks/useLiveMatches";
import type { EnhancedJob } from "@/utils/jobMatching";

export const CATALOG_PAGE_SIZE = 20;
export type CatalogJob = LiveJob & EnhancedJob;
export const CATALOG_QUERY_MAX = 120;
/** What the server recognised in the typed text. Identifiers are language-independent. */
export interface CatalogInterpretation {
  countries: string[];
  occupations: { id: string; labels: Record<string, string> }[];
  terms: string[];
}
export interface CatalogPage {
  jobs: CatalogJob[];
  total: number;
  countries: string[];
  interpretation: CatalogInterpretation;
}

/** Text typed by the person: trimmed, single spaces, capped. Empty means "no text filter". */
export function catalogQueryText(value: string | null | undefined): string | null {
  const text = (value ?? "").replace(/\s+/g, " ").trim().slice(0, CATALOG_QUERY_MAX).trim();
  return text || null;
}

const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export function parseInterpretation(raw: unknown): CatalogInterpretation {
  const q = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const occupations = (Array.isArray(q.occupations) ? q.occupations : []).flatMap((o) => {
    const r = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
    if (typeof r.id !== "string") return [];
    const labels: Record<string, string> = {};
    for (const [lang, label] of Object.entries((r.labels && typeof r.labels === "object" ? r.labels : {}) as Record<string, unknown>)) {
      if (typeof label === "string") labels[lang] = label;
    }
    return [{ id: r.id, labels }];
  });
  return { countries: strings(q.countries), occupations, terms: strings(q.terms) };
}

/** Label of a recognised occupation in the interface language; never pretends a missing translation exists. */
export function occupationLabel(o: { id: string; labels: Record<string, string> }, language: string): string {
  return o.labels[language.slice(0, 2).toLowerCase()] ?? o.labels.en ?? o.id;
}

/** Only the protected card payload is used. Manual offers have no match score. */
export function catalogJobFromServer(raw: unknown): CatalogJob {
  const row = raw as Record<string, unknown>;
  const job = liveMatchToJob(matchFromServer(raw));
  return {
    ...job,
    id: `catalog_${job.catalogJobId}`,
    matchScore: undefined,
    matchDetails: [], matchReasons: [], negativeSignals: [],
    description: job.locked ? "" : typeof row.description === "string" ? row.description : typeof row.summary_cs === "string" ? row.summary_cs : "",
    aiSummary: "",
  };
}

export function parseCatalogPage(raw: unknown): CatalogPage {
  if (!raw || typeof raw !== "object") throw new Error("Invalid catalog response");
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.jobs) || !Number.isInteger(r.total) || Number(r.total) < 0 || !Array.isArray(r.countries)) {
    throw new Error("Invalid catalog response");
  }
  return { jobs: r.jobs.map(catalogJobFromServer), total: Number(r.total), countries: r.countries.filter((c): c is string => typeof c === "string"), interpretation: parseInterpretation(r.query) };
}

export function catalogPageNumber(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50001 ? n : 1;
}