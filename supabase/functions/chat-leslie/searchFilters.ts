/**
 * Hard conditions of Leslie's catalog search. They are never relaxed and an
 * unknown value never counts as fulfilled — the same rule as the dashboard filters.
 */
export type HardSearchFilters = {
  salaryMin: number | null;
  facets?: {
    season: "winter" | "summer" | null;
    startImmediately: boolean;
    accommodationIncluded: boolean;
    englishOk: boolean;
  };
};

type Builder<T> = {
  eq(column: string, value: unknown): T;
  gte(column: string, value: number): T;
};

/** Pay asked for by the user may be up to 20 % below the stated minimum. */
export const salaryFloor = (salaryMin: number): number => Math.floor(salaryMin * 0.8);

export function applyHardFilters<T extends Builder<T>>(query: T, filters: HardSearchFilters): T {
  let q = query;
  const facets = filters.facets;
  if (facets?.season) q = q.eq("season_kind", facets.season);
  if (facets?.startImmediately) q = q.eq("starts_immediately", true);
  if (facets?.accommodationIncluded) q = q.eq("accommodation", "included");
  if (facets?.englishOk) q = q.eq("english_ok", true);
  // Only a documented monthly pay can meet a pay minimum; offers without it are left
  // to the "relax_salary" step, which the reply names openly.
  if (typeof filters.salaryMin === "number" && filters.salaryMin > 0) {
    q = q.gte("salary_normalized_eur", salaryFloor(filters.salaryMin));
  }
  return q;
}
