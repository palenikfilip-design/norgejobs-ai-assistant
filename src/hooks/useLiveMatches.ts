import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadPresetMatches, unionPresetMatches, type PresetMatches } from "@/lib/presetMatches";
import { supabase } from "@/integrations/supabase/client";
import type { Job } from "@/data/mockJobs";
import { toUserAccess, type UserAccess } from "@/hooks/useUserAccess";

/**
 * Architecture note: matches are scoped by (user_id, preset_id).
 * - AVATAR  = stable identity (profiles row)
 * - PRESET  = current search intent (user_presets row, all selected active presets)
 * The server stores matches and returns each card by the user's plan: a locked
 * card carries no employer, link, description or contact — those arrive only
 * after the server confirms an unlock.
 */

import { readDocumentedPay, type DocumentedPay } from "@/lib/jobPay";

export interface CatalogFacts {
  pay?: DocumentedPay | null;
  salary: string | null;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  country: string | null;
  company: string | null;
  display_category: string | null;
  accommodation: string | null;
  beginner_friendly: boolean;
  english_ok: boolean;
  starts_immediately: boolean;
  season_kind: "winter" | "summer" | null;
  season_years: string | null;
  /** ISO codes of documented language requirements; empty when the offer documents none. */
  languages_required: string[];
  /** General benefit tags from a fixed list; never the original wording. */
  benefit_tags: string[];
}

export interface LiveMatch {
  match_id: string;
  /** Catalogue id; null when the offer is no longer in the catalogue. */
  job_id: string | null;
  unlocked: boolean;
  source_portal: string;
  title: string;
  company: string | null;
  location: string | null;
  region: string | null;
  country: string | null;
  url: string | null;
  job_type: string | null;
  score: number;
  reasons: string[];
  category: string | null;
  is_seasonal: boolean | null;
  dimensions: Record<string, number> | null;
  warnings: string[];
  company_signal: string | null;
  view_count: number;
  created_at: string | null;
  catalog: CatalogFacts | null;
}

export type UnlockStatus = "ok" | "limit_reached" | "rate_limited" | "not_found" | "error";

type Raw = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Maps one server card. Nothing is filled in for a locked card beyond what the server sent. */
export function matchFromServer(raw: unknown): LiveMatch {
  const r = (raw && typeof raw === "object" ? raw : {}) as Raw;
  const unlocked = r.unlocked === true;
  const hasCatalog = !!str(r.job_id);
  return {
    match_id: str(r.match_id) ?? "",
    job_id: str(r.job_id),
    unlocked,
    source_portal: unlocked ? str(r.source_portal) ?? "unknown" : "unknown",
    title: str(r.title) ?? "",
    company: unlocked ? str(r.company) : null,
    location: unlocked ? str(r.location) : null,
    region: str(r.region),
    country: str(r.country),
    url: unlocked ? str(r.url) : null,
    job_type: str(r.job_type),
    score: num(r.score) ?? 0,
    reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
    category: str(r.category),
    is_seasonal: typeof r.is_seasonal === "boolean" ? r.is_seasonal : null,
    dimensions: r.dimensions && typeof r.dimensions === "object" ? (r.dimensions as Record<string, number>) : null,
    warnings: Array.isArray(r.warnings) ? (r.warnings as string[]) : [],
    company_signal: str(r.company_signal),
    view_count: num(r.view_count) ?? 0,
    created_at: str(r.created_at),
    catalog: hasCatalog ? {
      pay: readDocumentedPay(r.pay),
      salary: str(r.salary),
      salary_min: num(r.salary_min),
      salary_max: num(r.salary_max),
      currency: str(r.currency),
      country: str(r.country),
      company: unlocked ? str(r.company) : null,
      display_category: str(r.display_category),
      accommodation: str(r.accommodation),
      beginner_friendly: r.beginner_friendly === true,
      english_ok: r.english_ok === true,
      starts_immediately: r.starts_immediately === true,
      season_kind: r.season_kind === "winter" || r.season_kind === "summer" ? r.season_kind : null,
      season_years: str(r.season_years),
      languages_required: Array.isArray(r.languages_required) ? r.languages_required.filter((x): x is string => typeof x === "string" && /^[a-z]{2}$/.test(x)) : [],
      benefit_tags: Array.isArray(r.benefit_tags) ? r.benefit_tags.filter((x): x is string => typeof x === "string" && /^[a-z_]+$/.test(x)) : [],
    } : null,
  };
}

const PORTAL_TO_SOURCE_ID: Record<string, string> = {
  "mpsv.cz": "mpsv_cz",
  "nav.no": "nav",
};

export type LiveJob = Job & {
  matchScore?: number;
  matchReasons?: string[];
  category?: string | null;
  isSeasonal?: boolean | null;
  scoreDimensions?: Record<string, number> | null;
  warnings?: string[];
  companySignal?: string | null;
  catalog?: CatalogFacts | null;
  /** True while the server has not released the employer, link and details. */
  locked: boolean;
  catalogJobId: string | null;
  viewCount: number;
};

export function liveMatchToJob(m: LiveMatch): LiveJob {
  const open = m.unlocked && !!m.url;
  return {
    // Unlocked cards keep the long-standing id so saved jobs and preferences still match.
    id: open ? `live_${m.source_portal}_${m.url}` : `locked_${m.job_id ?? m.match_id}`,
    title: m.title,
    country: m.country || "Unknown",
    city: (open ? m.location : m.region) || "—",
    salary: m.catalog?.salary || "Salary not specified",
    type: m.job_type || "Full-time",
    description: open ? "View original posting for full details." : "",
    skills: [],
    requiredSkills: [],
    requiredLanguages: [],
    experienceRequired: "any",
    certificationsRequired: [],
    applicants: undefined,
    positions: 1,
    avgDaysToFill: undefined,
    sourceId: open ? PORTAL_TO_SOURCE_ID[m.source_portal] ?? m.source_portal : "",
    sourceUrl: open ? m.url ?? undefined : undefined,
    matchScore: m.score,
    matchReasons: m.reasons,
    category: m.category,
    isSeasonal: m.is_seasonal,
    scoreDimensions: m.dimensions,
    warnings: m.warnings,
    companySignal: open ? m.company_signal : null,
    company: open ? m.company || "Unknown employer" : "",
    catalog: m.catalog,
    locked: !open,
    catalogJobId: m.job_id,
    viewCount: m.view_count,
  } as LiveJob;
}

/** Stored results only: selection changes never start AI matching. */
export function useLiveMatches(userId: string | null, presetIds: string[], enabled = true) {
  const client = useQueryClient();
  const ids = [...new Set(presetIds)].sort();
  const queryKey = ["stored-preset-matches", userId, ids];
  const query = useQuery({
    queryKey,
    enabled: enabled && !!userId && ids.length > 0,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const groups = await loadPresetMatches(ids, async (id, offset) => {
        const { data, error } = await supabase.rpc("get_my_matches", {
          p_preset_id: id, p_limit: 50, p_offset: offset,
        }).abortSignal(signal);
        if (error) throw new Error(error.message);
        const payload = (data ?? {}) as { matches?: unknown[]; total?: number; active?: number };
        if (!Array.isArray(payload.matches)) throw new Error("Invalid stored matches response");
        return {
          matches: payload.matches.map(matchFromServer),
          total: payload.total ?? 0,
          active: payload.active ?? 0,
        };
      }, signal);
      return { groups, loadedAt: new Date() };
    },
  });
  // Never show an old selection, a partial union, or failed reads as empty success.
  const loading = enabled && !!userId && ids.length > 0 && query.isFetching;
  const groups: PresetMatches[] = enabled && !loading && !query.isError ? query.data?.groups ?? [] : [];
  const matches = unionPresetMatches(groups);
  const times = matches.map(m => m.created_at ? new Date(m.created_at).getTime() : 0).filter(Number.isFinite).filter(t => t > 0);
  const refresh = useCallback(async () => {
    if (enabled && userId && ids.length > 0) await query.refetch();
  }, [enabled, userId, ids.join(","), query.refetch]);

  /** Unlock still uses the shared server ledger, preserving every preset's score. */
  const unlock = useCallback(async (jobId: string): Promise<{ status: UnlockStatus; access: UserAccess | null }> => {
    const { data, error } = await supabase.rpc("unlock_job", { p_job_id: jobId });
    if (error) return { status: "error", access: null };
    const res = (data ?? {}) as { status?: UnlockStatus; job?: Raw; access?: unknown };
    const access = res.access ? toUserAccess(res.access) : null;
    if (res.status === "ok" && res.job) {
      client.setQueryData<{ groups: PresetMatches[]; loadedAt: Date }>(queryKey, previous => previous ? {
        ...previous,
        groups: previous.groups.map(group => ({ ...group, matches: group.matches.map(m => m.job_id !== jobId ? m : matchFromServer({
          ...res.job, match_id: m.match_id, score: m.score, reasons: m.reasons, dimensions: m.dimensions,
          warnings: m.warnings, company_signal: m.company_signal, created_at: m.created_at,
          category: m.category, is_seasonal: m.is_seasonal,
        })) })),
      } : previous);
    }
    return { status: res.status ?? "error", access };
  }, [client, userId, ids.join(",")]);

  return {
    matches, presetMatches: groups, loading,
    error: enabled && query.isError ? query.error.message : null,
    refresh, unlock,
    lastUpdated: times.length ? new Date(Math.max(...times)) : null,
    lastLoadedAt: groups.length ? query.data?.loadedAt ?? null : null,
    hiddenCount: groups.reduce((n, group) => n + Math.max(0, group.total - group.active), 0),
    activeCount: matches.length,
  };
}
