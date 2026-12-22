export function accountRedirect(path: string, signedIn: boolean, employer: boolean, admin = false): string | null {
  const employerArea = path === "/employer" || path.startsWith("/employer/");
  const adminArea = path === "/admin" || path.startsWith("/admin/");
  const seekerArea = /^\/(onboarding|dashboard|chat|profile|preset|presets|sources|premium|saved|applications|cv|cover-letters|insights)(\/|$)/.test(path);
  if (!signedIn) return employerArea || seekerArea || adminArea ? "/login" : null;
  if (adminArea) return admin ? null : employer ? "/employer/dashboard" : "/dashboard";
  if (employer && (seekerArea || ["/", "/login", "/signup", "/for-employers", "/auth/callback"].includes(path))) return "/employer/dashboard";
  if (!employer && (employerArea || path === "/auth/callback")) return "/dashboard";
  return null;
}
