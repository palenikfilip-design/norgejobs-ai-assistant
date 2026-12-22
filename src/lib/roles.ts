import { supabase } from "@/integrations/supabase/client";

export interface AccountRoles { employer: boolean; admin: boolean }

/** Roles come only from the protected user_roles table; a failed lookup throws so callers fail closed. */
export async function fetchAccountRoles(userId: string): Promise<AccountRoles> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw error;
  const roles = (data ?? []).map((r) => r.role);
  return { employer: roles.includes("employer"), admin: roles.includes("admin") };
}

/** True only for a signed-in administrator; any error counts as "not an administrator". */
export async function currentUserIsAdmin(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return false;
    return (await fetchAccountRoles(data.user.id)).admin;
  } catch {
    return false;
  }
}
