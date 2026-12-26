import { assertEquals } from "jsr:@std/assert@1";
import { Body } from "./schema.ts";

const ok = (v: unknown) => Body.safeParse(v).success;

Deno.test("accepts a plain slug up to 255 characters", () => {
  for (const slug of ["a", "A-b-9", "a".repeat(255)]) assertEquals(ok({ slug }), true, slug.slice(0, 20));
});

Deno.test("rejects anything that is not a plain slug", () => {
  for (const v of [null, undefined, "x", [], {}, { slug: "" }, { slug: "a b" }, { slug: "a/b" }, { slug: "../x" }, { slug: "a".repeat(256) },
    { slug: 1 }, { slug: null }, { slug: ["a"] }, { slug: "a\n" }, { slug: "á" }, { slug: "a%2f" }, { slug: "a_b" }, { slug: "a.b" }]) {
    assertEquals(ok(v), false, JSON.stringify(v)?.slice(0, 40));
  }
});

Deno.test("drops extra fields such as a storage path", () => {
  const r = Body.safeParse({ slug: "firma", path: "other-user/logo.png" });
  assertEquals(r.success && Object.keys(r.data), ["slug"]);
});
