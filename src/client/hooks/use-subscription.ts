import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import type { UserSubscription } from "@/types/api/responses";

/**
 * Hook return type for subscription data
 */
interface UseSubscriptionResult {
  subscription: UserSubscription | null;
  isSubscribed: boolean;
  isPro: boolean;
  isPremium: boolean;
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
  } = useSWR<UserSubscription | null>(
    user?.id ? "/api/subscription" : null,
    fetcher,
    swrConfigs.subscription
  );

  // Unified Pro user check logic
  const isSubscribed = !!subscription && subscription.status === "active";
  const isPro =
    isSubscribed && subscription.plan?.name?.toLowerCase().includes("pro");
  const isPremium =
    isSubscribed && subscription.plan?.name?.toLowerCase().includes("premium");

  const canUseFeature = (feature: string): boolean => {
    if (!subscription || subscription.status !== "active") return false;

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
    subscription: subscription ?? null,
    isSubscribed,
    isPro,
    isPremium,
    isLoading: isLoading || authLoading,
    error: error ?? null,
    canUseFeature,
    refreshSubscription: () => mutate(),
  };
}
