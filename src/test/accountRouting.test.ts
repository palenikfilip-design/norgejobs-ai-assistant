import { describe, expect, it } from "vitest";
import { accountRedirect } from "@/lib/accountRouting";

describe("account route separation", () => {
  it("keeps employers out of onboarding and every seeker page", () => {
    for (const path of ["/onboarding", "/dashboard", "/chat", "/profile/edit", "/preset/new", "/presets", "/sources", "/premium", "/saved", "/cv", "/cv/123", "/cover-letters", "/insights"]) {
      expect(accountRedirect(path, true, true)).toBe("/employer/dashboard");
    }
  });
  it("blocks job seekers from employer pages", () => {
    expect(accountRedirect("/employer/company", true, false)).toBe("/dashboard");
    expect(accountRedirect("/employer/dashboard", true, false)).toBe("/dashboard");
  });
  it("keeps company pages public", () => {
    expect(accountRedirect("/company/example", false, false)).toBeNull();
  });
  it("routes confirmed employer sessions to their area", () => {
    expect(accountRedirect("/auth/callback", true, true)).toBe("/employer/dashboard");
    expect(accountRedirect("/employer/company", true, true)).toBeNull();
  });
  it("requires login before company setup", () => {
    expect(accountRedirect("/employer/company", false, false)).toBe("/login");
  });
  it("sends signed-out visitors of administration pages to login", () => {
    for (const path of ["/admin", "/admin/stats", "/admin/archiles/review", "/admin/employer-jobs"]) {
      expect(accountRedirect(path, false, false, false)).toBe("/login");
    }
  });
  it("keeps job seekers and employers without the admin role out of administration", () => {
    for (const path of ["/admin", "/admin/sources", "/admin/portals", "/admin/archiles", "/admin/archiles/chat"]) {
      expect(accountRedirect(path, true, false, false)).toBe("/dashboard");
      expect(accountRedirect(path, true, true, false)).toBe("/employer/dashboard");
    }
  });
  it("lets administrators into every administration page", () => {
    for (const path of ["/admin", "/admin/stats", "/admin/archiles/autonomy", "/admin/employer-jobs"]) {
      expect(accountRedirect(path, true, false, true)).toBeNull();
    }
  });
  it("treats a missing admin flag as not an administrator", () => {
    expect(accountRedirect("/admin", true, false)).toBe("/dashboard");
  });
});
