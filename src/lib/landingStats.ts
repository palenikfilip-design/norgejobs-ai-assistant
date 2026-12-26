import type { LeslieStats } from "@/data/statsFallback";

/** Only the returned server snapshot is authoritative; never merge browser history. */
export function parseLandingStats(value: unknown): LeslieStats {
  if (!value || typeof value !== "object") throw new Error("stats_unavailable");
  const source = value as LeslieStats;
  if (source.fallback || !Number.isInteger(source.total_active_jobs) || source.total_active_jobs < 0) {
    throw new Error("stats_unavailable");
  }
  const result: LeslieStats = {};
  for (const key of ["total_active_jobs", "quality_active_jobs", "active_companies", "countries_covered", "active_sources", "jobs_today"] as const) {
    const number = source[key];
    if (typeof number === "number" && Number.isInteger(number) && number >= 0) result[key] = number;
  }
  result.computed_at = typeof source.computed_at === "string" && Number.isFinite(Date.parse(source.computed_at)) ? source.computed_at : null;
  result.stale = source.stale === true;
  result.from_snapshot = source.from_snapshot === true;
  return result;
}

export function isLandingSnapshotStale(stats: LeslieStats, now = Date.now()): boolean {
  return !!stats.stale || !stats.computed_at || now - Date.parse(stats.computed_at) > 30 * 60 * 1000;
}
