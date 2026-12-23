import { supabase } from "@/integrations/supabase/client";

/**
 * Deterministic mock "views" counter for a job (stable per id).
 * Used only for mock data (e.g. DailyInsights demo).
 * Real per-job views arrive with each card from the server; registerJobView(url)
 * below counts a click on an unlocked offer.
 */
export const getJobViews = (jobId: string): number => {
  let h = 0;
  for (let i = 0; i < jobId.length; i++) {
    h = (h * 31 + jobId.charCodeAt(i)) >>> 0;
  }
  // Range: ~120 – 4200 views
  return 120 + (h % 4080);
};

export const formatViews = (n: number): string => {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
};

/**
 * Register a view for the given job URL. The server counts it only for an offer the
 * user opened today, once per user, offer and day. Returns the offer's view count,
 * or 0 when nothing may be shown.
 */
export async function registerJobView(url: string): Promise<number> {
  if (!url) return 0;
  const { data, error } = await supabase.rpc("register_job_view", { p_job_url: url });
  if (error) {
    console.error("register_job_view failed:", error);
    return 0;
  }
  return (data as number | null) ?? 0;
}
