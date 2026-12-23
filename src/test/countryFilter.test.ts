import { describe, expect, it } from "vitest";
import { MAX_COUNTRIES, countryListUnusable, parseCountryList, safeCountryList, safeCountryName } from "../../supabase/functions/_shared/countries";

describe("country lists used to filter the catalogue", () => {
  it("keeps ordinary country and region names", () => {
    expect(safeCountryList(["Norway", " United  Kingdom ", "Česko", "Côte d'Ivoire", "UK-IE", "Remote"]))
      .toEqual(["Norway", "United Kingdom", "Česko", "Côte d'Ivoire", "UK-IE", "Remote"]);
  });
  it("refuses values that could change the filter", () => {
    for (const bad of ['Norway\\",country.neq.x', 'x"),or(id.not.is.null', "Norway,Sweden", "a)", "(b", "x\\", "No*way", "%", "Norway;", "1=1", "N", "a".repeat(61)]) {
      expect(safeCountryName(bad)).toBeNull();
    }
    expect(safeCountryName(42)).toBeNull();
    expect(safeCountryName({ a: 1 })).toBeNull();
  });
  it("drops refused entries but keeps the valid ones, without duplicates", () => {
    expect(parseCountryList(["Norway", 'x\\"', "norway", "Sweden", ""])).toEqual({ countries: ["Norway", "Sweden"], rejected: 1 });
  });
  it("never lets a fully refused list become an unfiltered search", () => {
    expect(countryListUnusable(['x\\",id.not.is.null'])).toBe(true);
    expect(countryListUnusable("Norway")).toBe(true);
    expect(countryListUnusable([])).toBe(false);
    expect(countryListUnusable(undefined)).toBe(false);
    expect(countryListUnusable(["Norway", "((("])).toBe(false);
  });
  it("caps the number of countries", () => {
    const many = Array.from({ length: 60 }, (_, i) => `Land ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    expect(safeCountryList(many)).toHaveLength(MAX_COUNTRIES);
  });
});
