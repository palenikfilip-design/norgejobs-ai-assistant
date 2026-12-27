/** Documented offer pay only. Currency conversion never changes the time unit. */
export type PayPeriod = "hour" | "month" | "year";
export type RatesCzk = Record<string, number>;
export const PAY_CURRENCIES = ["CZK", "EUR", "NOK", "SEK", "DKK", "CHF", "GBP", "USD", "CAD", "AUD", "PLN", "HUF", "RON", "UAH"] as const;
export const MAX_RATE_AGE_DAYS = 7;
export interface DocumentedPay { min: number; max: number; currency: string; period: PayPeriod | null; basis: "gross" | "net" | null }
export interface MinimumWage { country: string; sector: "general" | "hospitality" | "agriculture"; hourly_amount: number; currency: string; year: number; valid_from: string; label: string; source_url: string }

export function readDocumentedPay(raw: unknown): DocumentedPay | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.min !== "number" || typeof p.max !== "number" || !Number.isFinite(p.min) || !Number.isFinite(p.max)
      || p.min <= 0 || p.max < p.min || typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency)) return null;
  return { min: p.min, max: p.max, currency: p.currency,
    period: p.period === "hour" || p.period === "month" || p.period === "year" ? p.period : null,
    basis: p.basis === "gross" || p.basis === "net" ? p.basis : null };
}
export function isRateFresh(date: string | null | undefined, today = new Date()): boolean {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const age = (Date.parse(today.toISOString().slice(0,10)) - Date.parse(date)) / 86400000;
  return Number.isFinite(age) && age >= 0 && age <= MAX_RATE_AGE_DAYS;
}
export function convertPay(pay: DocumentedPay, target: string, rates: RatesCzk): DocumentedPay | null {
  if (pay.currency === target) return pay;
  const from = pay.currency === "CZK" ? 1 : rates[pay.currency];
  const to = target === "CZK" ? 1 : rates[target];
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= 0) return null;
  return { ...pay, min: pay.min * from / to, max: pay.max * from / to, currency: target };
}
export type PayLine = { kind: "pay" | "none"; text: string; approx: boolean; conversion?: string; note?: string };
export function buildPayLine(input: {
  pay?: DocumentedPay | null; salaryText?: string | null; salaryMin?: number | null; salaryMax?: number | null;
  currency?: string | null; country?: string | null; category?: string | null; ratesCzk: RatesCzk;
  minimumWages?: MinimumWage[]; targetCurrency?: string; rateDates?: Record<string,string>; language?: string; today?: Date;
}): PayLine {
  const en = (input.language ?? "cs").startsWith("en");
  const pay = input.pay;
  if (!pay) return { kind: "none", text: en ? "Salary not stated" : "Mzda neuvedena", approx: false };
  const fmt = (n: number) => n.toLocaleString(en ? "en-GB" : "cs-CZ", { maximumFractionDigits: 2 });
  const unit = pay.period ? (en ? { hour: "/hour", month: "/month", year: "/year" } : { hour: "/hod", month: "/měsíc", year: "/rok" })[pay.period]
    : (en ? " · period not stated" : " · jednotka neuvedena");
  const basis = pay.basis ? (en ? { gross: "gross", net: "net" } : { gross: "hrubého", net: "čistého" })[pay.basis] : (en ? "gross/net not stated" : "hrubá/čistá neuvedena");
  const line = (p: DocumentedPay) => `${fmt(p.min)}${p.min !== p.max ? `–${fmt(p.max)}` : ""} ${p.currency}${unit}`;
  const out: PayLine = { kind: "pay", text: `${line(pay)} · ${basis}`, approx: false };
  const target = input.targetCurrency ?? "EUR";
  if (target !== pay.currency) {
    const fresh = (c: string) => c === "CZK" || isRateFresh(input.rateDates?.[c], input.today);
    const converted = fresh(pay.currency) && fresh(target) ? convertPay(pay, target, input.ratesCzk) : null;
    if (converted) out.conversion = `${en ? "Approx." : "Orientačně"} ${line(converted)} · ČNB ${input.rateDates?.[pay.currency === "CZK" ? target : pay.currency]}`;
    else out.note = en ? "Conversion unavailable: missing or stale rate." : "Přepočet nedostupný: chybějící nebo zastaralý kurz.";
  }
  return out;
}
