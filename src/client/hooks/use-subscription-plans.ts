import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";

interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number; // cents
  currency: string;
  interval: "month" | "year";
  features: string[] | string;
  isActive: boolean;
  stripePriceId?: string | null;
  stripeProductId?: string | null;
}

type SubscriptionPlansResponse =
  | { success: true; plans: SubscriptionPlan[] }
  | { success: false; error: string };

interface UseSubscriptionPlansResult {
  plans: SubscriptionPlan[];
  isLoading: boolean;
  error: Error | null;
}

export function useSubscriptionPlans(): UseSubscriptionPlansResult {
  const { data, error, isLoading } = useSWR<SubscriptionPlansResponse>(
    "/api/subscription/plans",
    fetcher,
    swrConfigs.subscription
  );

  if (data?.success !== true) {
    return {
      plans: [],
      isLoading,
      error: error ?? null,
    };
  }

  return {
    plans: data.plans,
    isLoading,
    error: error ?? null,
  };
}


