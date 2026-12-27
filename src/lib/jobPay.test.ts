import { describe, it, expect } from "vitest";
import { buildPayLine, convertPay, isRateFresh, readDocumentedPay, type DocumentedPay } from "./jobPay";
const base: DocumentedPay = { min: 15, max: 20, currency: "EUR", period: "hour", basis: null };
const today = new Date("2026-12-27T09:00:00Z");
const input = { ratesCzk: { EUR: 25, NOK: 2.5, CZK: 1 }, rateDates: { EUR: "2026-12-23", NOK: "2026-12-23" }, today };
describe("documented salary and conversion", () => {
 it("preserves the hourly range and actual currency", () => { const l=buildPayLine({...input,pay:base,targetCurrency:"CZK"}); expect(l.text).toBe("15–20 EUR/hod · hrubá/čistá neuvedena"); expect(l.conversion).toContain("375–500 CZK/hod"); });
 it.each(["hour","month","year"] as const)("conversion never changes %s to another time unit", period => { expect(convertPay({...base,period},"NOK",input.ratesCzk)).toEqual({...base,period,currency:"NOK",min:150,max:200}); });
 it("does not substitute a statutory minimum for missing salary",()=> { expect(buildPayLine({...input,pay:null,country:"Germany",minimumWages:[{country:"Germany",sector:"general",hourly_amount:13.9,currency:"EUR",year:2026,valid_from:"2026-01-01",label:"minimum",source_url:"https://example.com"}]}).kind).toBe("none"); });
 it("does not infer a missing period from magnitude",()=> { expect(readDocumentedPay({...base,min:60000,max:60000,period:null})?.period).toBeNull(); expect(buildPayLine({...input,pay:{...base,period:null}}).text).toContain("jednotka neuvedena"); });
 it("shows gross or net only when documented",()=> { expect(buildPayLine({...input,pay:{...base,basis:"gross"}}).text).toContain("hrubého"); expect(buildPayLine({...input,pay:{...base,basis:"net"}}).text).toContain("čistého"); });
 it("formats a single monthly amount without an invented range",()=> { expect(buildPayLine({...input,pay:{...base,min:2100,max:2100,period:"month"}}).text).toBe("2 100 EUR/měsíc · hrubá/čistá neuvedena"); });
 it("does not convert missing, stale or future rates",()=> { for(const date of [undefined,"2026-12-19","2026-12-28"]) { const l=buildPayLine({...input,pay:base,targetCurrency:"CZK",rateDates:date?{EUR:date}:{}}); expect(l.conversion).toBeUndefined(); expect(l.note).toContain("Přepočet nedostupný"); } });
 it("uses per-currency freshness and a seven-day maximum",()=> { expect(isRateFresh("2026-12-20",today)).toBe(true); expect(isRateFresh("2026-12-19",today)).toBe(false); expect(isRateFresh("bad",today)).toBe(false); });
 it("does not require a currency rate for the original amount",()=> { expect(buildPayLine({ratesCzk:{},pay:base,targetCurrency:"EUR",today}).text).toContain("15–20 EUR/hod"); });
 it("keeps currency choice independent from interface language",()=> { for(const language of ["cs","en"]) expect(buildPayLine({...input,pay:base,targetCurrency:"NOK",language}).conversion).toContain("NOK"); });
 it("rejects invalid, missing or reversed amounts",()=> { for(const p of [null,{...base,min:0},{...base,max:10},{...base,currency:"$"},{...base,min:Infinity}]) expect(readDocumentedPay(p)).toBeNull(); });
 it("does not invent a rate for UAH",()=> { expect(convertPay(base,"UAH",input.ratesCzk)).toBeNull(); });
});
