/** Card tags and quick filters derived from catalog facts (computed in the DB from existing data). */

export interface JobFacts {
  beginnerFriendly?: boolean | null;
  englishOk?: boolean | null;
  accommodation?: string | null;
  startsImmediately?: boolean | null;
  seasonKind?: "winter" | "summer" | null;
  seasonYears?: string | null;
  /** ISO codes of documented language requirements. */
  languages?: string[] | null;
  /** General benefit tags from the fixed list. */
  benefitTags?: string[] | null;
}

export const BENEFIT_LABELS: Record<string, { cs: string; en: string }> = {
  accommodation: { cs: "Ubytování", en: "Accommodation" },
  food: { cs: "Stravování", en: "Meals" },
  company_car: { cs: "Služební auto", en: "Company car" },
  travel_allowance: { cs: "Doprava", en: "Transport" },
  health_insurance: { cs: "Pojištění", en: "Insurance" },
  training: { cs: "Školení", en: "Training" },
  relocation_support: { cs: "Příspěvek na přestěhování", en: "Relocation support" },
  performance_bonus: { cs: "Bonusy", en: "Bonuses" },
  remote_work: { cs: "Práce z domova", en: "Remote work" },
  flexible_hours: { cs: "Flexibilní pracovní doba", en: "Flexible hours" },
};

function languageName(code: string, lang: "cs" | "en"): string {
  try { return new Intl.DisplayNames([lang], { type: "language" }).of(code) ?? code; } catch { return code; }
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
  if (f.languages?.length) tags.push(`${cs ? "Jazyk" : "Language"}: ${f.languages.map(c => languageName(c, lang)).join(", ")}`);
  for (const b of f.benefitTags ?? []) {
    if (b === "accommodation" && f.accommodation === "included") continue; // already said above
    const label = BENEFIT_LABELS[b];
    if (label) tags.push(label[lang]);
  }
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

/** "City, Country" for an opened card; the country is not repeated when the place already ends with it. */
export function placeLine(place: string | null | undefined, country: string | null | undefined): string {
  const p = place && place !== "—" ? place.trim() : "";
  const c = (country ?? "").trim();
  if (!p) return c;
  if (!c || p.toLowerCase() === c.toLowerCase() || p.toLowerCase().endsWith(", " + c.toLowerCase())) return p;
  return `${p}, ${c}`;
}
