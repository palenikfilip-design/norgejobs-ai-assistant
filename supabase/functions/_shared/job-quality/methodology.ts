export const METHODOLOGY = Object.freeze({ version: "2C.1-v1.2.0", parametersProvisional: true, maxEvidenceDays: 7, reviewAgeDays: 90, minDescriptionCharacters: 100 });
export function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|amp|lt|gt|quot);/gi, " ").replace(/\s+/g, " ").trim() : "";
}
export function normalized(value: unknown): string { return text(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase(); }
export function timestamp(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T| |$)/.test(value)) return null;
  const day = value.slice(0, 10), d = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(d) || new Date(d).toISOString().slice(0, 10) !== day) return null;
  const n = Date.parse(value); return Number.isFinite(n) ? n : null;
}
export function fresh(at: unknown, now: number): boolean {
  const t = timestamp(at); return t !== null && t <= now && now - t <= METHODOLOGY.maxEvidenceDays * 86400000;
}
const COUNTRY_ALIASES: Record<string, string> = {
  no: "no", norway: "no", norge: "no", norsko: "no", de: "de", germany: "de", deutschland: "de", nemecko: "de",
  at: "at", austria: "at", osterreich: "at", rakousko: "at", cz: "cz", czechia: "cz", "czech republic": "cz", cesko: "cz",
  sk: "sk", slovakia: "sk", slovensko: "sk", se: "se", sweden: "se", svedsko: "se", fi: "fi", finland: "fi", finsko: "fi",
  us: "us", usa: "us", "united states": "us", "united states of america": "us", ca: "ca", canada: "ca", kanada: "ca",
  gb: "gb", uk: "gb", "united kingdom": "gb", "great britain": "gb", pl: "pl", poland: "pl", polsko: "pl",
  fr: "fr", france: "fr", francie: "fr", dk: "dk", denmark: "dk", dansko: "dk", ch: "ch", switzerland: "ch", svycarsko: "ch",
};
export function countryCode(value: unknown): string | null { return COUNTRY_ALIASES[normalized(value)] ?? null; }
/** Only complete comma-separated country names, never city guessing or two-letter street abbreviations. */
export function explicitLocationCountries(location: unknown): string[] {
  return [...new Set(text(location).split(",").map(v => normalized(v.trim())).filter(v => v.length > 3).map(v => COUNTRY_ALIASES[v]).filter(Boolean))];
}
export function safeWebUrl(raw: unknown): boolean {
  try {
    const u = new URL(String(raw ?? ""));
    return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password && (!u.port || ["80", "443"].includes(u.port))
      && u.hostname.includes(".") && !/(^|\.)(localhost|local|internal|invalid|test)$/.test(u.hostname)
      && !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) && !u.hostname.includes(":");
  } catch { return false; }
}
