import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { OfferFilterRequest } from "@/lib/offerFilters";

export interface FilterOption { value: string; label: string }
interface RawOptions { categories: { id: string; cs: string; en: string }[]; occupations: { id: string; labels: Record<string, string> }[] }

/** Categories and professions the filters may offer, with labels in the interface language. */
export function useOfferFilterOptions(userId: string | null, language: string) {
  const query = useQuery({
    queryKey: ["offer-filter-options", userId], enabled: !!userId, staleTime: Infinity, retry: 1,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("catalog_filter_options").abortSignal(signal);
      if (error) throw error;
      return data as unknown as RawOptions;
    },
  });
  return useMemo(() => {
    const lang = language.slice(0, 2).toLowerCase();
    const categories: FilterOption[] = (query.data?.categories ?? []).map(c => ({ value: c.id, label: lang === "cs" || lang === "sk" ? c.cs : c.en }));
    const professions: FilterOption[] = (query.data?.occupations ?? [])
      .map(o => ({ value: o.id, label: o.labels?.[lang] ?? o.labels?.en ?? o.id }))
      .sort((a, b) => a.label.localeCompare(b.label, lang));
    return { categories, professions };
  }, [query.data, language]);
}

function useDebounced<T>(value: T, ms: number): T {
  const [state, setState] = useState(value);
  useEffect(() => { const id = setTimeout(() => setState(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return state;
}

/**
 * Recommended results: asks the server which of the loaded offers pass the filters,
 * with the same rules the whole-catalog search uses. `allowed` is null when no filter is set.
 */
export function useFilteredJobIds(userId: string | null, jobIds: string[], request: OfferFilterRequest) {
  const ids = useMemo(() => [...new Set(jobIds)].sort(), [jobIds]);
  const key = request.kind === "server" ? JSON.stringify(request.payload) : request.kind;
  const settled = useDebounced(key, 300);
  const active = request.kind === "server" && ids.length > 0;
  const query = useQuery({
    queryKey: ["offer-filter", userId, ids, settled], enabled: active && !!userId && settled !== "none" && settled !== "impossible",
    retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("filter_job_ids", { p_ids: ids, p_filters: JSON.parse(settled) }).abortSignal(signal);
      if (error) throw error;
      return new Set((data ?? []) as string[]);
    },
  });
  if (request.kind === "none") return { active: false, allowed: null as Set<string> | null, pending: false, error: false };
  if (request.kind === "impossible" || ids.length === 0) return { active: true, allowed: new Set<string>(), pending: false, error: false };
  const pending = settled !== key || query.isFetching;
  // While a changed filter is being decided nothing is shown: results of the previous filter would mislead.
  if (pending) return { active: true, allowed: null, pending: true, error: false };
  return { active: true, allowed: query.isError ? new Set<string>() : query.data ?? null, pending: false, error: query.isError };
}
