import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

/**
 * AI Stats data structure
 */
interface AIStatsData {
  totalGenerations: number;
  thisMonthGenerations: number;
  lastGenerated?: string;
}

/**
 * Hook to fetch AI generation statistics
 */
export function useAIStats() {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<AIStatsData | null>(
    isAuthenticated && user?.id ? "/api/ai/stats" : null,
    fetcher,
    swrConfigs.aiStats
  );

  return {
    data: data || null,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
