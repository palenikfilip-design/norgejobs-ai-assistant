import { describe, expect, it } from "vitest";
import { DEFAULT_SELECT, safeFilterValue, safeSelect } from "../../supabase/functions/chat-archiles/catalogFields";

describe("admin assistant returns only listed catalogue fields", () => {
  it("keeps allowed columns and drops everything else", () => {
    expect(safeSelect("id, title ,raw_data,description,url,company")).toBe("id,title,company");
  });
  it.each(["*", "raw_data", "id:url", "companies(*)", "description::text", "", 42, null, undefined])(
    "falls back to the default list for %s", (v) => { expect(safeSelect(v)).toBe(DEFAULT_SELECT); });
  it("accepts only plain filter values", () => {
    expect(safeFilterValue("eq", "Norway")).toBe(true);
    expect(safeFilterValue("in", ["a", 1, true])).toBe(true);
    expect(safeFilterValue("eq", { a: 1 })).toBe(false);
    expect(safeFilterValue("in", "a,b")).toBe(false);
    expect(safeFilterValue("in", Array.from({ length: 51 }, () => "x"))).toBe(false);
  });
});
