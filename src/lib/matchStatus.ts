export type MatchSummaryState = "loading" | "error" | "empty" | "ready";

/**
 * A zero-length list is not an empty result until the current load has finished.
 * Existing matches remain useful while a refresh is in progress or fails.
 */
export function getMatchSummaryState(loading: boolean, error: string | null, count: number): MatchSummaryState {
  if (count > 0) return "ready";
  if (loading) return "loading";
  if (error) return "error";
  return "empty";
}
