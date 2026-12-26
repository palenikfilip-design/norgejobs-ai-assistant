import { describe, expect, it } from "vitest";
import { getMatchSummaryState } from "@/lib/matchStatus";

describe("getMatchSummaryState", () => {
  it("does not report an empty result while the initial load is running", () => {
    expect(getMatchSummaryState(true, null, 0)).toBe("loading");
  });

  it("keeps existing matches visible during a refresh", () => {
    expect(getMatchSummaryState(true, null, 11)).toBe("ready");
  });

  it("reports an empty result only after loading has finished", () => {
    expect(getMatchSummaryState(false, null, 0)).toBe("empty");
  });

  it("reports a failed load instead of a misleading zero", () => {
    expect(getMatchSummaryState(false, "Request failed", 0)).toBe("error");
  });
});
