import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface UserAccess {
  isPremium: boolean;
  dailyViewLimit: number;
  jobsViewedToday: number;
  lastResetDate: string;
  freeUnlocksAvailable: number;
  freeUnlocksUsed: number;
}

const defaultAccess: UserAccess = {
  isPremium: false,
  dailyViewLimit: 4,
  jobsViewedToday: 0,
  lastResetDate: new Date().toISOString().split("T")[0],
  freeUnlocksAvailable: 0,
  freeUnlocksUsed: 0,
};

/** Maps the server's answer; anything missing falls back to the free defaults. */
export function toUserAccess(raw: unknown): UserAccess {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    isPremium: r.is_premium === true,
    dailyViewLimit: num(r.daily_view_limit, defaultAccess.dailyViewLimit),
    jobsViewedToday: num(r.jobs_viewed_today, 0),
    lastResetDate: typeof r.last_reset_date === "string" ? r.last_reset_date : defaultAccess.lastResetDate,
    freeUnlocksAvailable: num(r.free_unlocks_available, 0),
    freeUnlocksUsed: num(r.free_unlocks_used, 0),
  };
}

// Premium, limits and counters are decided and written by the server only;
// this hook just reads them and asks the server to count a view or an unlock.
export function useUserAccess(userId: string | null) {
  const [access, setAccess] = useState<UserAccess>(defaultAccess);
  const [loading, setLoading] = useState(true);

  const loadAccess = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    const { data, error } = await supabase.rpc("get_my_access");
    setAccess(error ? defaultAccess : toUserAccess(data));
    setLoading(false);
  }, [userId]);

  useEffect(() => { loadAccess(); }, [loadAccess]);

  const canViewJob = access.isPremium || access.jobsViewedToday < access.dailyViewLimit;
  const remainingViews = Math.max(0, access.dailyViewLimit - access.jobsViewedToday);

  const recordJobView = useCallback(async () => {
    if (!userId || access.isPremium) return;
    setAccess(a => ({ ...a, jobsViewedToday: a.jobsViewedToday + 1 }));
    const { data, error } = await supabase.rpc("record_daily_job_view");
    if (!error) setAccess(toUserAccess(data));
  }, [userId, access.isPremium]);

  const useFreedUnlock = useCallback(async () => {
    if (!userId || access.freeUnlocksAvailable <= 0) return false;
    const { data, error } = await supabase.rpc("use_free_unlock");
    if (error) return false;
    setAccess(toUserAccess(data));
    return (data as { unlocked?: boolean } | null)?.unlocked === true;
  }, [userId, access.freeUnlocksAvailable]);

  return {
    access,
    loading,
    canViewJob,
    remainingViews,
    recordJobView,
    useFreedUnlock,
    reload: loadAccess,
  };
}
