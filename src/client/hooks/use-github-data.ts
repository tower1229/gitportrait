import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import type { GitHubDataResponse } from "@/types/api/responses";
import type { CompleteUserResponse } from "@/types/core/user";

/**
 * Hook return type for GitHub data
 */
interface UseGitHubDataResult {
  data: CompleteUserResponse | null;
  error: string | null;
  isLoading: boolean;
  refresh: () => void;
  isAuthenticated: boolean;
}

/**
 * Hook to fetch and manage GitHub user data
 *
 * Uses SWR for caching and deduplication with the github-specific config.
 */
export function useGithubData(): UseGitHubDataResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<GitHubDataResponse>(
    isAuthenticated && user?.id ? "/api/github/data" : null,
    fetcher,
    swrConfigs.github
  );

  return {
    data: data?.success ? data.data : null,
    error:
      error?.message || (data && !data.success ? data.error : null) || null,
    isLoading: authLoading || isLoading,
    refresh: () => mutate(),
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
