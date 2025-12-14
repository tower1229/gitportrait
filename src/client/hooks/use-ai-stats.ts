import useSWR from "swr";
import { useAuth } from "./use-auth";

interface AIStatsResponse {
  success: boolean;
  data: {
    totalGenerations: number;
    thisMonthGenerations: number;
    lastGenerated?: string;
  } | null;
}

const fetcher = (url: string): Promise<AIStatsResponse> =>
  fetch(url).then((res) => res.json());

export function useAIStats() {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<AIStatsResponse>(
    isAuthenticated && user?.id ? "/api/ai/stats" : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  return {
    data: data?.data || null,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
