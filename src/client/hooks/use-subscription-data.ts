/**
 * Subscription Data Hook
 *
 * Fetches current user's subscription status and plan information.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

/**
 * Subscription plan details
 */
export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  interval: string;
  features: string[];
}

/**
 * User subscription status
 */
export interface SubscriptionData {
  subscription: {
    id: string;
    planId: string;
    status: string;
    currentPeriodStart: number;
    currentPeriodEnd: number;
    isActive: boolean;
  } | null;
  plan: string;
  status: string;
}

/**
 * Hook return type
 */
export interface UseSubscriptionDataResult {
  data: SubscriptionData | undefined;
  subscription: SubscriptionData["subscription"];
  plan: string;
  status: string;
  isActive: boolean;
  error: Error | undefined;
  isLoading: boolean;
  refresh: () => void;
  isAuthenticated: boolean;
}

export function useSubscriptionData(): UseSubscriptionDataResult {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<SubscriptionData>(
    isAuthenticated && user?.id ? "/api/subscription" : null,
    fetcher,
    swrConfigs.subscription
  );

  return {
    data,
    subscription: data?.subscription ?? null,
    plan: data?.plan ?? "free",
    status: data?.status ?? "none",
    isActive: data?.subscription?.isActive ?? false,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
