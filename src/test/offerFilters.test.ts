import { describe, expect, it } from "vitest";
import { defaultFilters } from "@/types/jobFilters";
import { catalogFiltersFromParams, catalogFiltersToParams, defaultQuickFilters, offerFilterRequest } from "@/lib/offerFilters";
import { HOURS_PER_MONTH } from "@/lib/jobPay";

describe("shared offer filters", () => {
  it("sends nothing when no filter is set", () => {
    expect(offerFilterRequest(defaultFilters, defaultQuickFilters)).toEqual({ kind: "none" });
  });
  it("turns every wired filter into the server request", () => {
    const request = offerFilterRequest(
      { ...defaultFilters, jobType: "Part-time", location: "  Oslo ", salaryMin: 2000, salaryMax: 3000, professionCategories: ["cook", "driver"] },
      { countries: ["Norway"], categories: ["hospitality"], type: "seasonal", facets: ["winter", "immediate"] });
    expect(request).toEqual({ kind: "server", payload: {
      countries: ["Norway"], categories: ["hospitality"], kind: "seasonal", job_type: "part_time", facets: ["winter", "immediate"],
      region: "Oslo", pay_min: 2000, pay_max: 3000, professions: ["cook", "driver"] } });
  });
  it("converts an hourly pay range to euros per month", () => {
    const request = offerFilterRequest({ ...defaultFilters, salaryMin: 15, salaryType: "hourly" }, defaultQuickFilters);
    expect(request).toEqual({ kind: "server", payload: { pay_min: Math.round(15 * HOURS_PER_MONTH) } });
  });
  it("filters languages by documented ISO codes and benefits by general tags", () => {
    const request = offerFilterRequest({ ...defaultFilters,
      languages: [{ language: "german", level: "B2" }, { language: "english", level: "" }, { language: "klingon", level: "" }], bonuses: ["food", "accommodation", "free_text"] }, defaultQuickFilters);
    expect(request).toEqual({ kind: "server", payload: { languages: ["de", "en"], benefits: ["accommodation", "food"] } });
    expect(offerFilterRequest({ ...defaultFilters, languages: [{ language: "klingon", level: "" }], bonuses: ["free_text"] }, defaultQuickFilters)).toEqual({ kind: "none" });
  });
  it("treats the Seasonal job type as the seasonal choice", () => {
    expect(offerFilterRequest({ ...defaultFilters, jobType: "Seasonal" }, defaultQuickFilters)).toEqual({ kind: "server", payload: { kind: "seasonal" } });
  });
  it("matches nothing when filters contradict each other", () => {
    expect(offerFilterRequest({ ...defaultFilters, jobType: "Seasonal" }, { ...defaultQuickFilters, type: "permanent" }).kind).toBe("impossible");
    expect(offerFilterRequest({ ...defaultFilters, countries: ["Germany"] }, { ...defaultQuickFilters, countries: ["Norway"] }).kind).toBe("impossible");
    expect(offerFilterRequest({ ...defaultFilters, salaryMin: 3000, salaryMax: 2000 }, defaultQuickFilters).kind).toBe("impossible");
  });
  it("keeps only countries chosen in both country controls", () => {
    expect(offerFilterRequest({ ...defaultFilters, countries: ["norway", "Germany"] }, { ...defaultQuickFilters, countries: ["Norway", "Austria"] }))
      .toEqual({ kind: "server", payload: { countries: ["Norway"] } });
  });
  it("keeps catalog filters in the address and returns to the first page", () => {
    const state = { quick: { countries: [], categories: ["logistics", "sales"], type: "permanent" as const, facets: ["english" as const] },
      filters: { ...defaultFilters, jobType: "Full-time", location: "Bayern", salaryMin: 12, salaryType: "hourly" as const, professionCategories: ["driver"],
        languages: [{ language: "german", level: "" }], bonuses: ["food", "travel_allowance"] } };
    const params = catalogFiltersToParams(new URLSearchParams("mode=catalog&catalogQuery=x&catalogPage=7"), state);
    expect(params.get("catalogPage")).toBe("1");
    expect(params.get("catalogQuery")).toBe("x");
    expect(catalogFiltersFromParams(params)).toEqual(state);
    expect([...catalogFiltersToParams(params, { quick: defaultQuickFilters, filters: defaultFilters }).keys()].sort()).toEqual(["catalogPage", "catalogQuery", "mode"]);
  });
  it("ignores invalid values typed into the address", () => {
    const state = catalogFiltersFromParams(new URLSearchParams("catalogKind=x&catalogFacets=winter,bad&catalogCategory=Bad%20One,tech&catalogPayMin=-5&catalogJobType=Anything"));
    expect(state.quick).toEqual({ countries: [], categories: ["tech"], type: "all", facets: ["winter"] });
    expect(state.filters).toEqual(defaultFilters);
  });
});
