/**
 * Hourly pay in CZK for job cards.
 * Source of truth for conversion rules: ČNB daily rates (exchange_rates table)
 * and verified statutory / collective minimums (minimum_wages table).
 */

export type PayPeriod = "hour" | "month" | "year";

export interface ParsedPay {
  min: number;
  max: number;
  currency: string;
  period: PayPeriod;
  /** true when the period was not stated and was inferred from the amount */
  periodInferred: boolean;
}

export interface MinimumWage {
  country: string;
  sector: "general" | "hospitality" | "agriculture";
  hourly_amount: number;
  currency: string;
  year: number;
  valid_from: string;
  label: string;
  source_url: string;
}

export type RatesCzk = Record<string, number>;

/** 40 h/week → hours per month / year. */
export const HOURS_PER_MONTH = (40 * 52) / 12;
export const HOURS_PER_YEAR = 40 * 52;

const COUNTRY_CURRENCY: Record<string, string> = {
  norway: "NOK", sweden: "SEK", denmark: "DKK", "united kingdom": "GBP", switzerland: "CHF",
  poland: "PLN", "czech republic": "CZK", czechia: "CZK", "united states": "USD", canada: "CAD",
  australia: "AUD", japan: "JPY", hungary: "HUF", romania: "RON", iceland: "ISK",
};

function currencyFor(text: string, fallback: string | null, country: string | null): string | null {
  const t = text.toUpperCase();
  const code = t.match(/\b(EUR|USD|GBP|CHF|NOK|SEK|DKK|PLN|CZK|CAD|AUD|HUF|JPY)\b/);
  if (code) return code[1];
  if (text.includes("€")) return "EUR";
  if (text.includes("£")) return "GBP";
  if (/kč/i.test(text)) return "CZK";
  if (/zł/i.test(text)) return "PLN";
  if (text.includes("$")) return (country ?? "").toLowerCase() === "canada" ? "CAD" : "USD";
  if (/\bkr\b|kr\./i.test(text)) return COUNTRY_CURRENCY[(country ?? "").toLowerCase()] ?? null;
  if (fallback) return fallback.toUpperCase();
  return COUNTRY_CURRENCY[(country ?? "").toLowerCase()] ?? (country ? "EUR" : null);
}

function toNumber(raw: string): number {
  let r = raw.replace(/\s/g, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(r)) r = r.replace(/[.,]/g, "");
  else r = r.replace(",", ".");
  return Number(r);
}

function detectPeriod(text: string): PayPeriod | null {
  const t = text.toLowerCase();
  if (/(\/\s*h\b|\bper hour\b|\bhourly\b|\/hr\b|stunde|\bstd\b|timme|\/time\b|per time\b|\bhod|\bhour\b)/.test(t)) return "hour";
  if (/(month|monat|\/mo\b|\bmtl|měs|måned|månad|\bmnd\b|\/mån)/.test(t)) return "month";
  if (/(year|annual|jahr|p\.a\.|\bår\b|per annum|\bpa\b)/.test(t)) return "year";
  return null;
}

export function parsePay(
  salaryText: string | null | undefined,
  opts: { min?: number | null; max?: number | null; currency?: string | null; country?: string | null; ratesCzk?: RatesCzk } = {},
): ParsedPay | null {
  const text = (salaryText ?? "").trim();
  let min: number | null = null;
  let max: number | null = null;
  if (text && !/not specified|neuveden/i.test(text)) {
    const nums = (text.match(/\d[\d\s.,]*\d|\d/g) ?? [])
      .map((n) => n.trim().replace(/[.,]$/, ""))
      .map(toNumber)
      .filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length > 0) {
      min = nums[0];
      max = nums.length > 1 ? nums[1] : nums[0];
    }
  }
  if (min == null && (opts.min || opts.max)) {
    min = Number(opts.min ?? opts.max);
    max = Number(opts.max ?? opts.min);
  }
  if (min == null || max == null || !(min > 0)) return null;
  if (max < min) [min, max] = [max, min];
  const currency = currencyFor(text, opts.currency ?? null, opts.country ?? null);
  if (!currency) return null;

  let period = detectPeriod(text);
  let periodInferred = false;
  if (!period) {
    // Infer from magnitude in EUR terms (marked "cca" on the card).
    const rates = opts.ratesCzk;
    const eurPerUnit = rates && rates[currency] && rates.EUR ? rates[currency] / rates.EUR : currency === "EUR" ? 1 : null;
    if (eurPerUnit == null) return null;
    const eur = max * eurPerUnit;
    period = eur <= 150 ? "hour" : eur <= 15000 ? "month" : "year";
    periodInferred = true;
  }
  return { min, max, currency, period, periodInferred };
}

export interface HourlyCzk {
  minKc: number;
  maxKc: number;
  approx: boolean;
}

export function toHourlyCzk(pay: ParsedPay, ratesCzk: RatesCzk): HourlyCzk | null {
  const rate = pay.currency === "CZK" ? 1 : ratesCzk[pay.currency];
  if (!rate) return null;
  const div = pay.period === "hour" ? 1 : pay.period === "month" ? HOURS_PER_MONTH : HOURS_PER_YEAR;
  return {
    minKc: Math.round((pay.min * rate) / div),
    maxKc: Math.round((pay.max * rate) / div),
    approx: pay.period !== "hour" || pay.periodInferred,
  };
}

const SECTOR_BY_CATEGORY: Record<string, MinimumWage["sector"]> = {
  hospitality: "hospitality",
  ski_resort: "hospitality",
  agriculture: "agriculture",
};

/** Sector-specific minimum where one exists, otherwise the general statutory one. */
export function findMinimumWage(country: string | null | undefined, category: string | null | undefined, list: MinimumWage[], today = new Date()): MinimumWage | null {
  if (!country) return null;
  const c = country.trim().toLowerCase();
  const iso = today.toISOString().slice(0, 10);
  const valid = list
    .filter((w) => w.country.toLowerCase() === c && w.valid_from <= iso)
    .sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  const sector = SECTOR_BY_CATEGORY[(category ?? "").toLowerCase()];
  return (sector && valid.find((w) => w.sector === sector)) || valid.find((w) => w.sector === "general") || null;
}

const fmt = (n: number) => n.toLocaleString("cs-CZ");

export type PayLine =
  | { kind: "pay"; text: string; approx: boolean }
  | { kind: "minimum"; text: string; sourceUrl: string; year: number }
  | { kind: "none"; text: string };

export function buildPayLine(input: {
  salaryText?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  country?: string | null;
  category?: string | null;
  ratesCzk: RatesCzk;
  minimumWages: MinimumWage[];
  today?: Date;
}): PayLine {
  const pay = parsePay(input.salaryText, { min: input.salaryMin, max: input.salaryMax, currency: input.currency, country: input.country, ratesCzk: input.ratesCzk });
  const hourly = pay ? toHourlyCzk(pay, input.ratesCzk) : null;
  if (hourly && hourly.maxKc > 0) {
    const range = hourly.minKc === hourly.maxKc ? fmt(hourly.minKc) : `${fmt(hourly.minKc)}–${fmt(hourly.maxKc)}`;
    return { kind: "pay", approx: hourly.approx, text: `${hourly.approx ? "cca " : ""}${range} Kč/hod` };
  }
  const min = findMinimumWage(input.country, input.category, input.minimumWages, input.today);
  const rate = min ? (min.currency === "CZK" ? 1 : input.ratesCzk[min.currency]) : null;
  if (min && rate) {
    return { kind: "minimum", sourceUrl: min.source_url, year: min.year, text: `min. ${fmt(Math.round(min.hourly_amount * rate))} Kč/hod (${min.label})` };
  }
  return { kind: "none", text: "Plat neuveden" };
}
