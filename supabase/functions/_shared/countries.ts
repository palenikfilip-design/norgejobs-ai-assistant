// Country lists arrive from the browser (search presets) or from the assistant's tool
// arguments. They end up in catalogue filters, so only plain country names pass:
// letters, spaces, dots, hyphens and apostrophes. Anything else is dropped here, once.
export const MAX_COUNTRIES = 30;
const COUNTRY_RE = /^\p{L}[\p{L} .'-]{1,59}$/u;

export function safeCountryName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").replace(/\s+/g, " ").trim();
  return COUNTRY_RE.test(name) ? name : null;
}

export type CountryList = { countries: string[]; rejected: number };

// Keeps valid names (first MAX_COUNTRIES, without duplicates) and counts what was refused.
export function parseCountryList(input: unknown): CountryList {
  if (!Array.isArray(input)) return { countries: [], rejected: input == null ? 0 : 1 };
  const seen = new Set<string>();
  const countries: string[] = [];
  let rejected = 0;
  for (const raw of input) {
    if (typeof raw === "string" && raw.trim() === "") continue;
    const name = safeCountryName(raw);
    if (!name) { rejected++; continue; }
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    if (countries.length >= MAX_COUNTRIES) { rejected++; continue; }
    seen.add(key);
    countries.push(name);
  }
  return { countries, rejected };
}

export const safeCountryList = (input: unknown): string[] => parseCountryList(input).countries;

// A list that was sent but holds no usable country must not turn into "search everywhere".
export const countryListUnusable = (input: unknown): boolean => {
  const r = parseCountryList(input);
  return r.rejected > 0 && r.countries.length === 0;
};
