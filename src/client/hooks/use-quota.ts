/**
 * Quota Hook
 *
 * PRD: GitHub数据版本管理与配额体系
 * Fetches and manages quota information for AI analysis and image generation.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import type { SettingsQuotaResponse } from "@/shared/types/quota-api";

export type QuotaData = SettingsQuotaResponse;

/**
 * Hook return type
 */
interface UseQuotaResult {
  quota: QuotaData | null;
  isLoading: boolean;
  error: Error | null;
  refresh: () => void;
}

/**
 * Hook to fetch user quota information
 */
export function useQuota(): UseQuotaResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    data: quota,
    error,
    isLoading: swrLoading,
    mutate,
  } = useSWR<QuotaData>(
    isAuthenticated && user?.id ? "/api/settings/quota" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: false,
      dedupingInterval: 60000, // Cache for 1 minute
    }
  );

  return {
    quota: quota ?? null,
    isLoading: authLoading || swrLoading,
    error: error ?? null,
    refresh: () => mutate(),
  };
}
