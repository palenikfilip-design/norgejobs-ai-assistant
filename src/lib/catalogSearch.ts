import { liveMatchToJob, matchFromServer, type LiveJob } from "@/hooks/useLiveMatches";
import type { EnhancedJob } from "@/utils/jobMatching";

export const CATALOG_PAGE_SIZE = 20;
export type CatalogJob = LiveJob & EnhancedJob;
export interface CatalogPage {
  jobs: CatalogJob[];
  total: number;
  countries: string[];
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
  return { jobs: r.jobs.map(catalogJobFromServer), total: Number(r.total), countries: r.countries.filter((c): c is string => typeof c === "string") };
}

export function catalogPageNumber(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50001 ? n : 1;
}