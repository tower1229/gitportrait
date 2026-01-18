/**
 * Quota Hook
 *
 * PRD: GitHub数据版本管理与配额体系
 * Fetches and manages quota information for AI analysis and image generation.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

/**
 * Quota data structure from API
 */
export interface QuotaData {
  plan: string;
  isPro: boolean;
  dataRefresh: {
    canRefresh: boolean;
    nextRefreshAt: number | null;
  };
  aiAnalysis: {
    canAnalyze: boolean;
    lifetimeRemaining: number;
    lifetimeUsed: number; // PRD: AI分析配额优化
    lifetimeTotal: number; // PRD: AI分析配额优化
    monthlyRemaining: number;
    monthlyUsed: number; // PRD: AI分析配额优化
    monthlyTotal: number; // PRD: AI分析配额优化
    monthlyResetAt?: number;
  };
  aiPortrait: {
    canGenerate: boolean;
    lifetimeRemaining: number;
    lifetimeUsed: number; // PRD: AI分析配额优化
    lifetimeTotal: number; // PRD: AI分析配额优化
    monthlyRemaining: number;
    monthlyUsed: number; // PRD: AI分析配额优化
    monthlyTotal: number; // PRD: AI分析配额优化
    monthlyResetAt?: number;
  };
}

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
