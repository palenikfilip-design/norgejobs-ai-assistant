import { describe, it, expect } from "vitest";
import { buildPayLine, parsePay, toHourlyCzk, findMinimumWage, type MinimumWage } from "./jobPay";
import { jobTags, matchesAllFacets } from "./jobFacts";

const rates = { EUR: 25, NOK: 2.3, GBP: 29, CZK: 1 };
const mins: MinimumWage[] = [
  { country: "Germany", sector: "general", hourly_amount: 13.9, currency: "EUR", year: 2026, valid_from: "2026-01-01", label: "zákonné minimum", source_url: "https://x" },
  { country: "Norway", sector: "hospitality", hourly_amount: 215.29, currency: "NOK", year: 2026, valid_from: "2026-11-06", label: "minimum dle kolektivní smlouvy", source_url: "https://y" },
];

describe("pay in CZK", () => {
  it("keeps hourly figures hourly without cca", () => {
    const line = buildPayLine({ salaryText: "15–16 EUR/h", ratesCzk: rates, minimumWages: mins });
    expect(line.text).toBe("375–400 Kč/hod");
  });
  it("converts monthly to hourly at 40 h/week, marked cca", () => {
    const h = toHourlyCzk({ min: 3466.67, max: 3466.67, currency: "EUR", period: "month", periodInferred: false }, rates)!;
    expect(h.minKc).toBe(500);
    expect(h.approx).toBe(true);
  });
  it("converts yearly to hourly (2080 h)", () => {
    const p = parsePay("€41,600 – €41,600 per year", { ratesCzk: rates })!;
    expect(toHourlyCzk(p, rates)!.minKc).toBe(500);
  });
  it("shows the statutory minimum when no salary", () => {
    const line = buildPayLine({ salaryText: null, country: "Germany", ratesCzk: rates, minimumWages: mins, today: new Date("2026-11-29") });
    expect(line.text).toBe("min. 348 Kč/hod (zákonné minimum)");
  });
  it("prefers the hospitality collective minimum where one applies", () => {
    const w = findMinimumWage("Norway", "hospitality", mins, new Date("2026-11-29"));
    expect(w?.hourly_amount).toBe(215.29);
  });
  it("shows nothing invented for a country without a verified minimum", () => {
    const line = buildPayLine({ salaryText: null, country: "Sweden", ratesCzk: rates, minimumWages: mins });
    expect(line.kind).toBe("none");
  });
});

describe("tags and quick filters", () => {
  it("shows only tags the data supports", () => {
    expect(jobTags({ englishOk: true, accommodation: "available", seasonKind: "winter", seasonYears: "2026/27" })).toEqual(["Stačí angličtina", "Zima 2026/27"]);
  });
  it("requires all selected filters", () => {
    expect(matchesAllFacets({ seasonKind: "winter", accommodation: "included" }, ["winter", "accommodation"])).toBe(true);
    expect(matchesAllFacets({ seasonKind: "winter" }, ["winter", "english"])).toBe(false);
  });
});
