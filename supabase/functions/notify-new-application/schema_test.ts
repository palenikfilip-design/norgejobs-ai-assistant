import { assertEquals } from "jsr:@std/assert@1";
import { Body, isEmail } from "./schema.ts";

const U = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const ok = (v: unknown) => Body.safeParse(v).success;

Deno.test("accepts the same application ids as before", () => {
  for (const id of [U, U.toUpperCase(), "00000000-0000-0000-0000-000000000000", "00000000-0000-0000-0000-000000000001",
    "11111111-1111-1111-1111-111111111111", "ffffffff-ffff-ffff-ffff-ffffffffffff", "3f2b8c1e-9a4d-4e6f-0b7a-1c2d3e4f5a6b"]) {
    assertEquals(ok({ application_id: id }), true, id);
  }
});

Deno.test("rejects anything that is not one application id", () => {
  for (const v of [null, undefined, "x", [], {}, { application_id: "" }, { application_id: "x" }, { application_id: 1 }, { application_id: null },
    { application_id: [U] }, { application_id: U + " " }, { application_id: " " + U }, { application_id: U + "\n" }, { application_id: U + "'--" },
    { application_id: U.replaceAll("-", "") }, { application_id: `{${U}}` }, { application_id: "urn:uuid:" + U }]) {
    assertEquals(ok(v), false, JSON.stringify(v)?.slice(0, 60));
  }
});

Deno.test("names the wrong field and nothing else", () => {
  const r = Body.safeParse({ application_id: "x" });
  assertEquals(!r.success && Object.keys(r.error.flatten().fieldErrors), ["application_id"]);
  const empty = Body.safeParse(null);
  assertEquals(!empty.success && Object.keys(empty.error.flatten().fieldErrors), []);
});

Deno.test("the request cannot carry a recipient, subject or text", () => {
  const r = Body.safeParse({ application_id: U, to: "evil@example.com", subject: "x", html: "<b>x</b>", message: "x" });
  assertEquals(r.success && Object.keys(r.data), ["application_id"]);
});

Deno.test("recipient check accepts one plain address only", () => {
  for (const a of ["a@b.cz", "A.B+c@firma.co.uk", "a_b@c.cz", "a@sub.domain.example.com"]) assertEquals(isEmail(a), true, a);
  for (const a of ["a@b", "@b.cz", "a@", "a b@c.cz", "a@b.cz\n", "a@b.cz,c@d.cz", "a@b.cz;c@d.cz", "<a@b.cz>", "Jan <a@b.cz>",
    "a@b.cz\r\nBcc: x@y.cz", "a@localhost", "a@[1.2.3.4]", "a..b@c.cz", ".a@c.cz", "a@b.cz ", "", null, undefined, ["a@b.cz"]]) {
    assertEquals(isEmail(a), false, JSON.stringify(a));
  }
});
