import { useQuery } from "@tanstack/react-query";
import { fetchAccountRoles } from "@/lib/roles";

export function useIsAdmin(userId: string | null | undefined): boolean {
  const { data } = useQuery({
    queryKey: ["is-admin", userId],
    queryFn: async () => (await fetchAccountRoles(userId!)).admin,
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  return data === true;
}
