import { describe, expect, it } from "vitest";
import { catalogJobFromServer, parseCatalogPage, catalogPageNumber } from "@/lib/catalogSearch";

describe("manual catalog cards", () => {
  it("never invents a score for unassessed jobs", () => {
    const job = catalogJobFromServer({ job_id: "one", title: "Warehouse", country: "Germany", unlocked: false });
    expect(job.matchScore).toBeUndefined();
    expect(job.matchReasons).toEqual([]);
  });
  it("keeps locked employer, description and link absent even on a malformed payload", () => {
    const job = catalogJobFromServer({ job_id: "one", unlocked: false, company: "private", description: "private", url: "https://private.example" });
    expect(job.company).toBe(""); expect(job.description).toBe(""); expect(job.sourceUrl).toBeUndefined();
  });
  it("preserves catalog identity after unlocking and uses server details", () => {
    const raw = { job_id: "one", title: "Job" };
    expect(catalogJobFromServer({ ...raw, unlocked: false }).id).toBe(catalogJobFromServer({ ...raw, unlocked: true, url: "https://example.org", description: "Full text" }).id);
    expect(catalogJobFromServer({ ...raw, unlocked: true, url: "https://example.org", description: "Full text" }).description).toBe("Full text");
  });
  it("retains exact server counts rather than counting the current page", () => {
    expect(parseCatalogPage({ jobs: [], total: 46127, countries: ["Germany"] }).total).toBe(46127);
  });
  it("rejects invalid responses rather than displaying a misleading zero", () => {
    expect(() => parseCatalogPage({ jobs: [] })).toThrow();
  });
  it("accepts only valid numbered pages", () => {
    expect(catalogPageNumber("2")).toBe(2);
    for (const value of [null, "-1", "1.5", "Infinity", "50002"]) expect(catalogPageNumber(value)).toBe(1);
  });
});