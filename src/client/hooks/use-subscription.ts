import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import { normalizePlanId } from "@/constants/subscription";

type SubscriptionStatusResponse =
  | {
      success: true;
      subscription: null;
      plan: "free";
      status: "none";
    }
  | {
      success: true;
      subscription: {
        id: string;
        planId: string;
        status: string;
        currentPeriodStart: number;
        currentPeriodEnd: number;
        isActive: boolean;
      };
      plan: string;
      status: string;
    }
  | {
      success: false;
      error: string;
    };

/**
 * Hook return type for subscription data
 */
interface UseSubscriptionResult {
  isSubscribed: boolean;
  isPro: boolean;
  isPremium: boolean;
  planId: "free" | "pro" | "premium" | (string & {});
  isLoading: boolean;
  error: Error | null;
  canUseFeature: (feature: string) => boolean;
  refreshSubscription: () => void;
}

/**
 * Hook to manage user subscription state
 *
 * Provides subscription status, feature access checks, and refresh capability.
 */
export function useSubscription(): UseSubscriptionResult {
  const { user, isLoading: authLoading } = useAuth();

  const {
    data: subscription,
    error,
    isLoading,
    mutate,
  } = useSWR<SubscriptionStatusResponse>(
    user?.id ? "/api/subscription" : null,
    fetcher,
    swrConfigs.subscription
  );

  const isSubscribed = subscription?.success === true && subscription.status === "active";
  const rawPlanId =
    subscription?.success === true ? String(subscription.plan || "free") : "free";
  const planId = normalizePlanId(rawPlanId);
  const isPro = isSubscribed && planId === "pro";
  const isPremium = isSubscribed && planId === "premium";

  const canUseFeature = (feature: string): boolean => {
    if (subscription?.success !== true || subscription.status !== "active") return false;

    switch (feature) {
      case "advanced_analytics":
        return isPro || isPremium;
      case "premium_support":
        return isPremium;
      case "ai_description":
        return isPro || isPremium;
      case "unlimited_share_links":
        return isPro || isPremium;
      default:
        return true;
    }
  };

  return {
    isSubscribed,
    isPro,
    isPremium,
    planId,
    isLoading: isLoading || authLoading,
    error: error ?? null,
    canUseFeature,
    refreshSubscription: () => mutate(),
  };
}
