import { describe, expect, it, vi } from "vitest";
import { liveMatchToJob, matchFromServer } from "@/hooks/useLiveMatches";
import { withAiLimit, beginAi, AI_UNUSED_HEADER } from "../../supabase/functions/_shared/aiUserLimit";

const preview = {
  match_id: "m1", job_id: "11111111-1111-1111-1111-111111111111", score: 82, reasons: ["Sedí obor"],
  title: "Číšník", country: "Austria", region: "Tirol", salary: "2 200 EUR", display_category: "gastro",
  english_ok: true, beginner_friendly: false, view_count: 7,
};

describe("locked job cards carry no employer, link or description", () => {
  it("keeps title, country, region, pay, category, tags and match on a locked card", () => {
    const job = liveMatchToJob(matchFromServer({ ...preview, unlocked: false }));
    expect(job.locked).toBe(true);
    expect(job.title).toBe("Číšník");
    expect(job.country).toBe("Austria");
    expect(job.city).toBe("Tirol");
    expect(job.matchScore).toBe(82);
    expect(job.catalog?.salary).toBe("2 200 EUR");
    expect(job.catalog?.display_category).toBe("gastro");
    expect(job.catalog?.english_ok).toBe(true);
  });

  it("drops employer, link and source even if a locked card arrived with them", () => {
    const job = liveMatchToJob(matchFromServer({
      ...preview, unlocked: false, company: "Hotel Alpenhof", url: "https://example.org/job/1",
      source_portal: "example", location: "Dorfstraße 1, Ischgl", description: "Call +43…",
    }));
    const text = JSON.stringify(job);
    expect(text).not.toContain("Alpenhof");
    expect(text).not.toContain("example.org");
    expect(text).not.toContain("Dorfstraße");
    expect(job.sourceUrl).toBeUndefined();
    expect(job.company).toBe("");
  });

  it("shows employer and link once the server marks the card unlocked", () => {
    const job = liveMatchToJob(matchFromServer({
      ...preview, unlocked: true, company: "Hotel Alpenhof", url: "https://example.org/job/1", source_portal: "example", location: "Ischgl",
    }));
    expect(job.locked).toBe(false);
    expect(job.company).toBe("Hotel Alpenhof");
    expect(job.sourceUrl).toBe("https://example.org/job/1");
    expect(job.id).toBe("live_example_https://example.org/job/1");
  });
});

const db = (decision: unknown, error: unknown = null) => {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => (fn === "ai_user_reserve" ? { data: (decision as any)?.ok ? { ...(decision as object), request_id: args._request, usage_date: "2026-12-25" } : decision, error } : { data: null, error: null }));
  return { rpc };
};
const ok = () => Promise.resolve(new Response("{}", { status: 200 }));

describe("per-user AI limits", () => {
  it("refuses with 429 when the daily limit is used up and never runs the request", async () => {
    const d = db({ ok: false, reason: "limit", used: 15, limit: 15, tier: "free" });
    const run = vi.fn(ok);
    const res = await withAiLimit(d, "u1", "chat", {}, run);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("ai_user_limit");
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a second request while one is still running", async () => {
    const res = await beginAi(db({ ok: false, reason: "busy", retry_after: 40 }), "u1", "chat", {});
    expect((res as Response).status).toBe(429);
    expect((await (res as Response).json()).error).toBe("ai_busy");
  });

  it("fails closed when the limit cannot be checked", async () => {
    const res = await beginAi(db(null, { message: "down" }), "u1", "chat", {});
    expect((res as Response).status).toBe(503);
  });

  it("counts a successful request and gives back a failed or unused one", async () => {
    const good = db({ ok: true });
    await withAiLimit(good, "u1", "match", {}, ok);
    expect(good.rpc).toHaveBeenLastCalledWith("ai_user_release", { _user: "u1", _kind: "match", _request: expect.any(String), _day: "2026-12-25", _refund: false });

    const failed = db({ ok: true });
    await withAiLimit(failed, "u1", "match", {}, () => Promise.resolve(new Response("{}", { status: 403 })));
    expect(failed.rpc).toHaveBeenLastCalledWith("ai_user_release", { _user: "u1", _kind: "match", _request: expect.any(String), _day: "2026-12-25", _refund: true });

    const unused = db({ ok: true });
    await withAiLimit(unused, "u1", "match", {}, () => Promise.resolve(new Response("{}", { status: 200, headers: { [AI_UNUSED_HEADER]: "1" } })));
    expect(unused.rpc).toHaveBeenLastCalledWith("ai_user_release", { _user: "u1", _kind: "match", _request: expect.any(String), _day: "2026-12-25", _refund: true });

    const crashed = db({ ok: true });
    await expect(withAiLimit(crashed, "u1", "match", {}, () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(crashed.rpc).toHaveBeenLastCalledWith("ai_user_release", { _user: "u1", _kind: "match", _request: expect.any(String), _day: "2026-12-25", _refund: true });
  });
});

describe("AI completion uses the reservation returned at start", () => {
  it("fails closed on an incomplete successful reservation", async () => {
    const rpc = vi.fn(async () => ({ data: { ok: true }, error: null }));
    const run = vi.fn(ok);
    const response = await withAiLimit({ rpc }, "u1", "chat", {}, run);
    expect(response.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("keeps the start day and token when completion occurs later", async () => {
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => ({ data: fn === "ai_user_reserve" ? { ok: true, request_id: args._request, usage_date: "2026-12-24" } : true, error: null }));
    await withAiLimit({ rpc }, "u1", "chat", {}, ok);
    expect(rpc).toHaveBeenLastCalledWith("ai_user_release", { _user: "u1", _kind: "chat", _request: rpc.mock.calls[0][1]._request, _day: "2026-12-24", _refund: false });
  });
});
