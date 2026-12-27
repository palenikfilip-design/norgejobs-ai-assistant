import { assertEquals } from "jsr:@std/assert@1";
import { applyHardFilters, salaryFloor } from "./searchFilters.ts";

class Recorder {
  calls: Array<[string, string, unknown]> = [];
  eq(column: string, value: unknown) { this.calls.push(["eq", column, value]); return this; }
  gte(column: string, value: number) { this.calls.push(["gte", column, value]); return this; }
  or(expr: string) { this.calls.push(["or", expr, null]); return this; }
}

Deno.test("no hard filter adds no condition", () => {
  const q = applyHardFilters(new Recorder(), { salaryMin: null, facets: { season: null, startImmediately: false, accommodationIncluded: false, englishOk: false } });
  assertEquals(q.calls, []);
});

Deno.test("pay minimum is met only by a documented pay, never by an unknown one", () => {
  const q = applyHardFilters(new Recorder(), { salaryMin: 2500 });
  assertEquals(q.calls, [["gte", "salary_normalized_eur", 2000]]);
  assertEquals(q.calls.some(([kind]) => kind === "or"), false);
  assertEquals(salaryFloor(2500), 2000);
});

Deno.test("zero or missing pay minimum is not a filter", () => {
  assertEquals(applyHardFilters(new Recorder(), { salaryMin: 0 }).calls, []);
  assertEquals(applyHardFilters(new Recorder(), { salaryMin: null }).calls, []);
});

Deno.test("quick filters read the same documented columns as the dashboard", () => {
  const q = applyHardFilters(new Recorder(), { salaryMin: null, facets: { season: "winter", startImmediately: true, accommodationIncluded: true, englishOk: true } });
  assertEquals(q.calls, [
    ["eq", "season_kind", "winter"],
    ["eq", "starts_immediately", true],
    ["eq", "accommodation", "included"],
    ["eq", "english_ok", true],
  ]);
});
