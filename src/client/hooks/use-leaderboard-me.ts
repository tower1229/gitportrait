/**
 * Leaderboard Me Hook
 *
 * PRD-07: Fetches current user's leaderboard rank and grade.
 * Handles 404 gracefully as it means no data or opted out.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";

/**
 * Leaderboard me response from API
 */
interface LeaderboardMeData {
  rank: number;
  grade: string;
  updatedAt: string;
}

/**
 * API response wrapper
 */
interface LeaderboardMeResponse {
  data: LeaderboardMeData;
}

/**
 * Status enum for leaderboard visibility
 */
export type LeaderboardStatus = "available" | "no_data" | "hidden" | "error";

/**
 * Hook return type
 */
interface UseLeaderboardMeResult {
  rank: number | null;
  grade: string | null;
  updatedAt: string | null;
  status: LeaderboardStatus;
  isLoading: boolean;
  error: Error | null;
  refresh: () => void;
}

/**
 * API error response type for type-safe error handling
 */
interface APIErrorResponse {
  error?: string;
  message?: string;
}

/**
 * Custom fetcher that handles 404 as a valid state (not an error)
 */
async function leaderboardMeFetcher(url: string): Promise<LeaderboardMeData | null> {
  const response = await fetch(url);

  // 404 means no data or opted out - this is a valid state, not an error
  if (response.status === 404) {
    const data = (await response.json()) as APIErrorResponse;
    // Check error message to determine status
    // "No contribution data found" = no_data
    // "opted out" = hidden
    throw new LeaderboardNotFoundError(data.error || "Not found");
  }

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const json = await response.json() as LeaderboardMeResponse;
  return json.data;
}

/**
 * Custom error for 404 handling
 */
class LeaderboardNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaderboardNotFoundError";
  }
}

/**
 * Hook to fetch current user's leaderboard rank
 *
 * Features:
 * - Fetches rank on mount (authenticated users only)
 * - Handles 404 gracefully (no data or hidden)
 * - Provides status indicator for UI rendering
 */
export function useLeaderboardMe(): UseLeaderboardMeResult {
  const { user, isAuthenticated } = useAuth();

  const {
    data,
    error,
    isLoading,
    mutate,
  } = useSWR<LeaderboardMeData | null>(
    isAuthenticated && user?.id ? "/api/leaderboard/me" : null,
    leaderboardMeFetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      // Don't retry on 404 (it's a valid state)
      shouldRetryOnError: (err) => !(err instanceof LeaderboardNotFoundError),
    }
  );

  // Determine status based on data and error
  let status: LeaderboardStatus = "available";
  if (error) {
    if (error instanceof LeaderboardNotFoundError) {
      // Check message to determine if hidden or no data
      if (error.message.toLowerCase().includes("opted out")) {
        status = "hidden";
      } else {
        status = "no_data";
      }
    } else {
      status = "error";
    }
  } else if (!data && !isLoading) {
    status = "no_data";
  }

  return {
    rank: data?.rank ?? null,
    grade: data?.grade ?? null,
    updatedAt: data?.updatedAt ?? null,
    status,
    isLoading,
    error: error instanceof LeaderboardNotFoundError ? null : (error ?? null),
    refresh: () => mutate(),
  };
}

