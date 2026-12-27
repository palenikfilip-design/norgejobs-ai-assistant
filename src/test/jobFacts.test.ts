import { describe, expect, it } from "vitest";
import { jobTags } from "@/lib/jobFacts";
import { matchFromServer } from "@/hooks/useLiveMatches";

describe("language and benefit tags on a card", () => {
  it("shows documented language requirements and general benefit tags", () => {
    expect(jobTags({ languages: ["de", "en"], benefitTags: ["food", "travel_allowance"] }, "cs")).toEqual(["Jazyk: němčina, angličtina", "Stravování", "Doprava"]);
  });
  it("shows nothing for unknown data and never repeats included accommodation", () => {
    expect(jobTags({ languages: [], benefitTags: [] }, "cs")).toEqual([]);
    expect(jobTags({ accommodation: "included", benefitTags: ["accommodation"] }, "cs")).toEqual(["Ubytování zajištěno"]);
  });
  it("drops a benefit that is not on the fixed list, so original wording never reaches a card", () => {
    expect(jobTags({ benefitTags: ["Hotel Alpenblick staff house"] }, "en")).toEqual([]);
    const locked = matchFromServer({ job_id: "one", unlocked: false, benefit_tags: ["food", "Call +43 660 1234567"], languages_required: ["de", "German B2 at Hotel X"] });
    expect(locked.catalog?.benefit_tags).toEqual(["food"]);
    expect(locked.catalog?.languages_required).toEqual(["de"]);
  });
});
