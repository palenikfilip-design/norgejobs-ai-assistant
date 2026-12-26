import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Job } from "@/data/mockJobs";
import i18n from "@/i18n";
import { toUserAccess, type UserAccess } from "@/hooks/useUserAccess";

/**
 * Architecture note: matches are scoped by (user_id, preset_id).
 * - AVATAR  = stable identity (profiles row)
 * - PRESET  = current search intent (user_presets row, one active at a time)
 * The server stores matches and returns each card by the user's plan: a locked
 * card carries no employer, link, description or contact — those arrive only
 * after the server confirms an unlock.
 */

export interface CatalogFacts {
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

/**
 * Cache-first match loading.
 * - On mount: read the stored matches through the server; show immediately if any.
 * - If none: trigger `match-jobs` (which stores them on the server), then read again.
 * - `refresh()` always re-runs `match-jobs`.
 */
export function useLiveMatches(avatar: unknown | null, enabled = true) {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<Date | null>(null);
  const [newlyAdded, setNewlyAdded] = useState<number | null>(null);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<Record<string, unknown> | null>(null);

  const loadActivePreset = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    const uid = u.user?.id;
    if (!uid) return null;
    const { data } = await supabase
      .from("user_presets")
      .select("*")
      .eq("user_id", uid)
      .eq("active", true)
      .limit(1)
      .maybeSingle();
    if (data) {
      setActivePresetId(data.id);
      // Keep the same object while the preset is unchanged, so the loaders that
      // depend on it are not recreated (which would restart the initial load forever).
      setActivePreset((prev) => (prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : (data as Record<string, unknown>)));
      return data;
    }
    setActivePresetId(null);
    setActivePreset(null);
    return null;
  }, []);

  const loadFromCache = useCallback(async (): Promise<LiveMatch[]> => {
    const { data, error } = await supabase.rpc("get_my_matches", {
      p_preset_id: activePresetId ?? undefined,
      p_limit: 50,
      p_offset: 0,
    });
    if (error) {
      console.error("matches load failed:", error);
      return [];
    }
    const payload = (data ?? {}) as { matches?: unknown[]; total?: number; active?: number };
    const rows = (payload.matches ?? []).map(matchFromServer);
    const total = payload.total ?? 0;
    const active = payload.active ?? 0;
    setActiveCount(active);
    setHiddenCount(Math.max(0, total - active));
    const times = rows.map((r) => (r.created_at ? new Date(r.created_at).getTime() : 0)).filter((t) => t > 0);
    // created_at belongs to the stored match; keep it separate from this screen's load time.
    setLastUpdated(times.length > 0 ? new Date(Math.max(...times)) : null);
    setLastLoadedAt(new Date());
    return rows;
  }, [activePresetId]);

  const fetchFromApiAndCache = useCallback(async (): Promise<{ added: number }> => {
    if (!avatar) return { added: 0 };
    const language = i18n.resolvedLanguage || i18n.language || "cs";
    const { data, error } = await supabase.functions.invoke("match-jobs", {
      body: { avatar, preset: activePreset, language },
    });
    if (error) throw error;
    return { added: Number((data as { added?: number } | null)?.added ?? 0) };
  }, [avatar, activePreset]);

  const refresh = useCallback(async () => {
    if (!avatar) return;
    setLoading(true);
    setError(null);
    setNewlyAdded(null);
    try {
      await loadActivePreset();
      const { added } = await fetchFromApiAndCache();
      setNewlyAdded(added);
      const cached = await loadFromCache();
      setMatches(cached);
    } catch (e) {
      console.error("refresh failed:", e);
      setError(e instanceof Error ? e.message : "Failed to load matches");
    } finally {
      setLoading(false);
    }
  }, [avatar, fetchFromApiAndCache, loadFromCache, loadActivePreset]);

  /** Asks the server to unlock one offer; the card gets its details only from the answer. */
  const unlock = useCallback(async (jobId: string): Promise<{ status: UnlockStatus; access: UserAccess | null }> => {
    const { data, error } = await supabase.rpc("unlock_job", { p_job_id: jobId });
    if (error) return { status: "error", access: null };
    const res = (data ?? {}) as { status?: UnlockStatus; job?: Raw; access?: unknown };
    const access = res.access ? toUserAccess(res.access) : null;
    if (res.status === "ok" && res.job) {
      const job = res.job;
      setMatches((prev) => prev.map((m) => {
        if (m.job_id !== jobId) return m;
        return matchFromServer({
          ...job, match_id: m.match_id, score: m.score, reasons: m.reasons, dimensions: m.dimensions,
          warnings: m.warnings, company_signal: m.company_signal, created_at: m.created_at,
          category: m.category, is_seasonal: m.is_seasonal,
        });
      }));
    }
    return { status: res.status ?? "error", access };
  }, []);

  // Initial load: cache-first, fallback to API+cache when empty.
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        await loadActivePreset();
        if (cancelled) return;
        // If profile says preferences changed since last scoring, force a fresh fetch
        let mustRescore = false;
        const { data: u } = await supabase.auth.getUser();
        const uid = u.user?.id;
        if (uid) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("needs_rescore")
            .eq("user_id", uid)
            .maybeSingle();
          mustRescore = !!prof?.needs_rescore;
        }

        const cached = await loadFromCache();
        if (cancelled) return;
        if (cached.length > 0 && !mustRescore) {
          setMatches(cached);
          setLoading(false);
          return;
        }
        if (!avatar) {
          if (cached.length > 0) setMatches(cached);
          setLoading(false);
          return;
        }
        await fetchFromApiAndCache();
        if (cancelled) return;
        if (mustRescore && uid) {
          await supabase
            .from("profiles")
            .update({ needs_rescore: false })
            .eq("user_id", uid);
        }
        const after = await loadFromCache();
        if (!cancelled) setMatches(after);
      } catch (e) {
        if (!cancelled) {
          console.error("initial match load failed:", e);
          setError(e instanceof Error ? e.message : "Failed to load matches");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [avatar, loadFromCache, fetchFromApiAndCache, loadActivePreset, enabled]);

  return {
    matches,
    loading,
    error,
    refresh,
    unlock,
    lastUpdated,
    lastLoadedAt,
    newlyAdded,
    hiddenCount,
    activeCount,
    activePresetId,
    reloadActivePreset: loadActivePreset,
  };
}
