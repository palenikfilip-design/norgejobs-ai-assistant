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
import dictionary from "../../supabase/search/dictionary.json";
import { catalogQueryText, occupationLabel, parseInterpretation, CATALOG_QUERY_MAX } from "@/lib/catalogSearch";
import { SUPPORTED_LANGUAGES } from "@/i18n";
import cs from "@/i18n/locales/cs.json";
import en from "@/i18n/locales/en.json";
import sk from "@/i18n/locales/sk.json";
import de from "@/i18n/locales/de.json";
import pl from "@/i18n/locales/pl.json";
import hu from "@/i18n/prepared/hu.json";
import uk from "@/i18n/prepared/uk.json";
import ro from "@/i18n/prepared/ro.json";

const EIGHT = ["cs", "en", "sk", "de", "hu", "uk", "ro", "pl"];
// Test-side approximation of the server normalisation, only to detect dictionary clashes.
const norm = (t: string) => t.replace(/^=/, "").toLowerCase().replace(/ß/g, "ss").replace(/ł/g, "l").replace(/ø/g, "o").replace(/æ/g, "ae")
  .normalize("NFD").replace(/(?<=[a-z])[\u0300-\u036f]+/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

describe("multilingual search dictionary", () => {
  it("covers exactly the eight search languages", () => {
    expect([...dictionary.languages].sort()).toEqual([...EIGHT].sort());
  });
  it("gives every fully supported country and every occupation a term in all eight languages", () => {
    for (const [code, c] of Object.entries(dictionary.countries)) {
      expect(code).toMatch(/^[A-Z]{2}$/);
      for (const lang of EIGHT) expect((c.terms as Record<string, string[]>)[lang]?.length, `${code}/${lang}`).toBeGreaterThan(0);
    }
    for (const [id, o] of Object.entries(dictionary.occupations)) {
      expect(id).toMatch(/^[a-z][a-z_]*$/);
      expect(dictionary.categories).toContain(o.category);
      for (const lang of EIGHT) expect((o.terms as Record<string, string[]>)[lang]?.length, `${id}/${lang}`).toBeGreaterThan(0);
    }
  });
  it("never maps one written form to two different countries, occupations or filler words", () => {
    const owner = new Map<string, string>();
    const claim = (concept: string, terms: Record<string, string[]>) => {
      for (const list of Object.values(terms)) for (const term of list) {
        const key = norm(term); const prev = owner.get(key);
        expect(prev === undefined || prev === concept, `"${term}" is both ${prev} and ${concept}`).toBe(true);
        owner.set(key, concept);
      }
    };
    for (const [code, c] of Object.entries(dictionary.countries)) claim(`country:${code}`, c.terms);
    for (const [code, name] of Object.entries(dictionary.countriesEnglishOnly)) claim(`country:${code}`, { en: [name] });
    for (const [id, o] of Object.entries(dictionary.occupations)) claim(`occupation:${id}`, o.terms);
    claim("stopword", dictionary.stopwords);
  });
});

describe("catalog text query", () => {
  it("trims, collapses spaces, caps the length and treats blank as no filter", () => {
    expect(catalogQueryText("  kuchař   Německo ")).toBe("kuchař Německo");
    expect(catalogQueryText("   ")).toBeNull(); expect(catalogQueryText(null)).toBeNull();
    expect(catalogQueryText("x".repeat(500))).toHaveLength(CATALOG_QUERY_MAX);
  });
  it("reads what the server recognised and tolerates an older response without it", () => {
    expect(parseCatalogPage({ jobs: [], total: 0, countries: [] }).interpretation).toEqual({ countries: [], occupations: [], terms: [] });
    const seen = parseInterpretation({ countries: ["Germany", 5], terms: ["python"], occupations: [{ id: "cook", labels: { cs: "kuchař", en: "cook" } }, { labels: {} }] });
    expect(seen).toEqual({ countries: ["Germany"], terms: ["python"], occupations: [{ id: "cook", labels: { cs: "kuchař", en: "cook" } }] });
  });
  it("labels an occupation in the interface language, else English, else its identifier", () => {
    const o = { id: "cook", labels: { cs: "kuchař", en: "cook" } };
    expect(occupationLabel(o, "cs-CZ")).toBe("kuchař"); expect(occupationLabel(o, "pl")).toBe("cook");
    expect(occupationLabel({ id: "cook", labels: {} }, "cs")).toBe("cook");
  });
});

describe("language readiness", () => {
  const added = ["queryLabel", "queryPlaceholder", "search", "clear", "queryHelp", "understood", "understoodCountry", "understoodOccupation", "understoodText", "countryConflict", "emptyQuery"];
  it("has the new search texts in every available and every prepared language", () => {
    for (const file of [cs, en, sk, de, pl, hu, uk, ro]) for (const key of added) expect((file.catalog as Record<string, string>)[key], key).toBeTruthy();
  });
  it("does not offer the unfinished Hungarian, Ukrainian and Romanian interface in the switcher", () => {
    expect(SUPPORTED_LANGUAGES.map(l => l.code).sort()).toEqual(["cs", "de", "en", "pl", "sk"]);
  });
});
