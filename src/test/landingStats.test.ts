import { describe, expect, it } from "vitest";
import { isLandingSnapshotStale, parseLandingStats } from "@/lib/landingStats";

describe("landing server snapshot", () => {
  it("keeps real zero counts including new jobs", () => {
    expect(parseLandingStats({ total_active_jobs: 0, jobs_today: 0 }).jobs_today).toBe(0);
  });
  it("rejects fallback and invalid totals instead of showing defaults", () => {
    for (const value of [null, {}, { fallback: true, total_active_jobs: 400 }, { total_active_jobs: -1 }, { total_active_jobs: "400" }, { total_active_jobs: NaN }]) {
      expect(() => parseLandingStats(value)).toThrow("stats_unavailable");
    }
  });
  it("never supplies missing fields or preserves old daily counts", () => {
    expect(parseLandingStats({ total_active_jobs: 800 })).toEqual({ total_active_jobs: 800, computed_at: null, stale: false, from_snapshot: false });
    expect(parseLandingStats({ total_active_jobs: 800, jobs_today: -1 }).jobs_today).toBeUndefined();
  });
  it("uses computation time, not ingestion time, and marks old or undated data", () => {
    const stats = parseLandingStats({ total_active_jobs: 800, computed_at: "2026-12-26T20:30:00Z", last_ingest_run: "2026-09-07T00:00:00Z" });
    expect(isLandingSnapshotStale(stats, Date.parse("2026-12-26T20:35:00Z"))).toBe(false);
    expect(isLandingSnapshotStale(stats, Date.parse("2026-12-26T21:01:00Z"))).toBe(true);
    expect(isLandingSnapshotStale({ ...stats, stale: true }, Date.parse("2026-12-26T20:35:00Z"))).toBe(true);
    expect(isLandingSnapshotStale({ total_active_jobs: 800 })).toBe(true);
    expect(parseLandingStats({ total_active_jobs: 800, computed_at: "wrong" }).computed_at).toBeNull();
  });
});
