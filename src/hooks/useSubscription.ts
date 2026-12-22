import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";

export interface Subscription {
  id: string;
  paddleSubscriptionId: string;
  productId: string;
  priceId: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  environment: string;
}

export function useSubscription(userId: string | null) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  // Whether the subscription counts as Premium is decided by the server.
  const [serverPremium, setServerPremium] = useState(false);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }

    const env = getPaddleEnvironment();

    const fetchSub = async () => {
      const { data } = await supabase
        .from("subscriptions")
        .select("*")
        .eq("user_id", userId)
        .eq("environment", env)
        .maybeSingle();
      const { data: premium, error: premiumError } = await supabase.rpc("my_premium");
      setServerPremium(!premiumError && premium === true);

      if (data) {
        setSubscription({
          id: data.id,
          paddleSubscriptionId: data.paddle_subscription_id,
          productId: data.product_id,
          priceId: data.price_id,
          status: data.status,
          currentPeriodEnd: data.current_period_end,
          cancelAtPeriodEnd: data.cancel_at_period_end,
          environment: data.environment,
        });
      }
      setLoading(false);
    };

    fetchSub();

    // Listen for realtime changes — unique channel per mount to avoid re-using a subscribed channel
    const channel = supabase.channel(`subscription-${userId}-${Math.random().toString(36).slice(2)}`);
    channel
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "subscriptions",
          filter: `user_id=eq.${userId}`,
        },
        () => fetchSub()
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  const isActive = serverPremium;
  const isCanceling = subscription?.cancelAtPeriodEnd === true && isActive;

  return { subscription, loading, isActive, isCanceling };
}
