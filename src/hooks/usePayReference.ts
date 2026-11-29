import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MinimumWage, RatesCzk } from "@/lib/jobPay";

/** ČNB rates + verified minimum wages; both are small public reference tables refreshed daily. */
export function usePayReference() {
  const { data } = useQuery({
    queryKey: ["pay-reference"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const [rates, mins] = await Promise.all([
        supabase.from("exchange_rates").select("currency,czk_per_unit,rate_date"),
        supabase.from("minimum_wages").select("country,sector,hourly_amount,currency,year,valid_from,label,source_url"),
      ]);
      const ratesCzk: RatesCzk = { CZK: 1 };
      for (const r of rates.data ?? []) ratesCzk[r.currency] = Number(r.czk_per_unit);
      const rateDate = (rates.data ?? [])[0]?.rate_date ?? null;
      return { ratesCzk, rateDate, minimumWages: (mins.data ?? []) as MinimumWage[] };
    },
  });
  return data ?? { ratesCzk: { CZK: 1 } as RatesCzk, rateDate: null as string | null, minimumWages: [] as MinimumWage[] };
}
