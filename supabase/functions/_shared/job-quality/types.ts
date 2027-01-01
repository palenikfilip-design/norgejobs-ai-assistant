import type { GoldFact } from "./goldStandard.ts";
import type { Indicators } from "./indicators.ts";
export const STATUSES = ["APPROVED", "NEEDS_ENRICHMENT", "NEEDS_REVIEW", "REJECTED", "EXPIRED", "UNVERIFIED"] as const;
export type QualityStatus = typeof STATUSES[number];
export type EvidenceKind = "documented" | "missing_catalog" | "unavailable_original" | "invalid" | "unverified";
export interface Reason { code: string; field: string; kind: EvidenceKind; severity: "info" | "warning" | "error"; source: string }
/** Evidence is explicit and offer-bound. Never infer it from last_liveness_check. */
export interface LinkEvidence {
  checkedAt: string; scope: "detail" | "listing"; status: number | null;
  identityMatched?: boolean; content: "job" | "closed" | "generic" | "blocked" | "unknown" | "not_job";
  source: string; jobId: string; requestedUrl: string;
}
export interface OriginalEvidence {
  checkedAt: string; jobId: string; source: string;
  unavailable?: string[]; country?: string; company?: string; title?: string;
}
export interface QualityJob {
  is_test?: boolean;
  id: string; url?: string | null; external_id?: string | null; source_portal?: string | null;
  title?: string | null; company?: string | null; description?: string | null;
  country?: string | null; location?: string | null; posted_at?: string | null;
  created_at?: string | null; fetched_at?: string | null; is_active?: boolean;
  salary_min?: number | null; salary_max?: number | null; currency?: string | null;
  salary_is_estimated?: boolean; salary?: string | null; raw_data?: Record<string, unknown> | null;
  job_type?: string | null; accommodation?: string | null; benefits?: unknown;
  language_requirements?: unknown; expiry_date?: string | null;
}
export interface Context {
  goldEvidence?: Record<string,GoldFact>;
  now: string; link?: LinkEvidence; original?: OriginalEvidence;
  duplicates?: { exact?: string[]; probable?: string[] };
}
export interface Evaluation {
  jobId: string; status: QualityStatus; reasons: Reason[]; methodologyVersion: string; checkedAt: string;
  gold: ReturnType<typeof import("./goldStandard.ts").evaluateGold>;
  indicators: Indicators;
  originalChecked: boolean; linkVerified: boolean; ageDays: number | null;
}
