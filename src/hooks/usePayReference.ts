import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isRateFresh, PAY_CURRENCIES, type MinimumWage, type RatesCzk } from "@/lib/jobPay";

import { useSearchParams } from "react-router-dom";

/** ČNB rates + verified minimum wages; both are small public reference tables refreshed daily. */
export function usePayReference() {
  const [params] = useSearchParams();
  const targetCurrency = PAY_CURRENCIES.includes(params.get("payCurrency") as typeof PAY_CURRENCIES[number]) ? params.get("payCurrency")! : "EUR";
  const { data } = useQuery({
    queryKey: ["pay-reference"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const [rates, mins] = await Promise.all([
        supabase.from("exchange_rates").select("currency,czk_per_unit,rate_date"),
        supabase.from("minimum_wages").select("country,sector,hourly_amount,currency,year,valid_from,label,source_url"),
      ]);
      if (rates.error) throw rates.error;
      const ratesCzk: RatesCzk = { CZK: 1 };
      const rateDates: Record<string,string> = {};
      for (const r of rates.data ?? []) {
        rateDates[r.currency] = r.rate_date;
        if (isRateFresh(r.rate_date) && Number(r.czk_per_unit)>0) ratesCzk[r.currency] = Number(r.czk_per_unit);
      }
      const rateDate = (rates.data ?? [])[0]?.rate_date ?? null;
      return { ratesCzk, rateDates, rateDate, minimumWages: (mins.data ?? []) as MinimumWage[] };
    },
  });
  return { ...(data ?? { ratesCzk: { CZK: 1 } as RatesCzk, rateDates: {} as Record<string,string>, rateDate: null as string | null, minimumWages: [] as MinimumWage[] }), targetCurrency };
}
