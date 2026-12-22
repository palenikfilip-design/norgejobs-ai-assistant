import { describe, expect, it } from "vitest";
import { toUserAccess } from "@/hooks/useUserAccess";

describe("access state comes only from the server answer", () => {
  it("is never Premium unless the server says so explicitly", () => {
    expect(toUserAccess(null).isPremium).toBe(false);
    expect(toUserAccess({}).isPremium).toBe(false);
    expect(toUserAccess({ is_premium: "true" }).isPremium).toBe(false);
    expect(toUserAccess({ is_premium: 1 }).isPremium).toBe(false);
    expect(toUserAccess({ is_premium: true }).isPremium).toBe(true);
  });
  it("falls back to the free limit of 4 views when the answer is incomplete", () => {
    const a = toUserAccess({ daily_view_limit: "999" });
    expect(a.dailyViewLimit).toBe(4);
    expect(a.jobsViewedToday).toBe(0);
    expect(a.freeUnlocksAvailable).toBe(0);
  });
  it("passes through the server's counters", () => {
    const a = toUserAccess({ is_premium: false, daily_view_limit: 5, jobs_viewed_today: 3, free_unlocks_available: 2, free_unlocks_used: 1, last_reset_date: "2026-12-22" });
    expect(a).toEqual({ isPremium: false, dailyViewLimit: 5, jobsViewedToday: 3, freeUnlocksAvailable: 2, freeUnlocksUsed: 1, lastResetDate: "2026-12-22" });
  });
});
