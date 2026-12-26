import { assertEquals } from "jsr:@std/assert@1";
import { Body } from "./schema.ts";

const U = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const fields = (v: unknown) => {
  const r = Body.safeParse(v);
  return r.success ? "ok" : Object.keys(r.error.flatten().fieldErrors).sort().join(",");
};

Deno.test("accepts the four review events with the same ids and note length as before", () => {
  for (const event of ["job_approved", "job_rejected", "company_approved", "company_rejected"]) assertEquals(fields({ event, company_id: U }), "ok");
  assertEquals(fields({ event: "job_rejected", company_id: U, job_id: U, note: "a".repeat(2000) }), "ok");
  assertEquals(fields({ event: "company_approved", company_id: "11111111-1111-1111-1111-111111111111" }), "ok");
  assertEquals(fields({ event: "job_approved", company_id: U, job_id: "00000000-0000-0000-0000-000000000001" }), "ok");
  assertEquals(fields({ event: "job_approved", company_id: U.toUpperCase() }), "ok");
});

Deno.test("names each wrong field", () => {
  assertEquals(fields({}), "company_id,event");
  assertEquals(fields(null), "");
  assertEquals(fields({ event: "company_approved" }), "company_id");
  for (const event of ["x", "COMPANY_APPROVED", ["company_approved"], 1, null]) assertEquals(fields({ event, company_id: U }), "event");
  for (const company_id of ["x", "", 1, null, [U], U + " ", U + "'--", U.replaceAll("-", "")]) assertEquals(fields({ event: "company_approved", company_id }), "company_id");
  for (const job_id of ["x", "", null, 1, U + "\n"]) assertEquals(fields({ event: "job_approved", company_id: U, job_id }), "job_id");
  for (const note of ["a".repeat(2001), 1, null, ["a"]]) assertEquals(fields({ event: "job_rejected", company_id: U, note }), "note");
});

Deno.test("the request cannot carry a recipient", () => {
  const r = Body.safeParse({ event: "company_approved", company_id: U, to: "evil@example.com", subject: "x" });
  assertEquals(r.success && Object.keys(r.data).sort(), ["company_id", "event"]);
});
