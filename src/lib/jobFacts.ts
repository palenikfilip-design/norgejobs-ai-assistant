/** Card tags and quick filters derived from catalog facts (computed in the DB from existing data). */

export interface JobFacts {
  beginnerFriendly?: boolean | null;
  englishOk?: boolean | null;
  accommodation?: string | null;
  startsImmediately?: boolean | null;
  seasonKind?: "winter" | "summer" | null;
  seasonYears?: string | null;
}

export type QuickFacet = "winter" | "summer" | "immediate" | "accommodation" | "english";
export const QUICK_FACETS: QuickFacet[] = ["winter", "summer", "immediate", "accommodation", "english"];

export function seasonLabel(f: JobFacts, lang: "cs" | "en" = "cs"): string | null {
  if (!f.seasonKind || !f.seasonYears) return null;
  const word = f.seasonKind === "winter" ? (lang === "cs" ? "Zima" : "Winter") : (lang === "cs" ? "Léto" : "Summer");
  return `${word} ${f.seasonYears}`;
}

export function jobTags(f: JobFacts, lang: "cs" | "en" = "cs"): string[] {
  const cs = lang === "cs";
  const tags: string[] = [];
  if (f.beginnerFriendly) tags.push(cs ? "Vhodné pro začátečníky" : "Good for beginners");
  if (f.englishOk) tags.push(cs ? "Stačí angličtina" : "English is enough");
  if (f.accommodation === "included") tags.push(cs ? "Ubytování zajištěno" : "Accommodation included");
  const s = seasonLabel(f, lang);
  if (s) tags.push(s);
  return tags;
}

export function matchesFacet(f: JobFacts, facet: QuickFacet): boolean {
  switch (facet) {
    case "winter": return f.seasonKind === "winter";
    case "summer": return f.seasonKind === "summer";
    case "immediate": return !!f.startsImmediately;
    case "accommodation": return f.accommodation === "included";
    case "english": return !!f.englishOk;
  }
}

export function matchesAllFacets(f: JobFacts, facets: QuickFacet[]): boolean {
  return facets.every((x) => matchesFacet(f, x));
}
