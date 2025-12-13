/**
 * Share Stats Hook
 *
 * PRD-01: PV Tracking & Share Stats
 * Fetches user's share link statistics including PV data.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";

// PRD-01: Type definitions for share stats response
export interface ShareLinkPvData {
  linkId: string;
  linkToken: string;
  pvTotal: number;
}

export interface ShareLinkWithPv extends ShareLinkPvData {
  templateType: string;
  expiresAt: number;
  isActive: boolean;
}

export interface ShareStatsData {
  totalPv: number;
  topLinks: ShareLinkPvData[];
  links: ShareLinkWithPv[];
}

export interface ShareStatsResponse {
  success: boolean;
  data: ShareStatsData;
}

export interface UseShareStatsResult {
  data: ShareStatsResponse | undefined;
  stats: ShareStatsData | undefined;
  totalPv: number;
  topLinks: ShareLinkPvData[];
  links: ShareLinkWithPv[];
  error: Error | undefined;
  isLoading: boolean;
  refresh: () => void;
  isAuthenticated: boolean;
}

const fetcher = (url: string): Promise<ShareStatsResponse> =>
  fetch(url).then((res) => res.json());

export function useShareStats(): UseShareStatsResult {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<ShareStatsResponse>(
    isAuthenticated && user?.id ? "/api/share/stats" : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  const stats = data?.data;

  return {
    data,
    stats,
    totalPv: stats?.totalPv ?? 0,
    topLinks: stats?.topLinks ?? [],
    links: stats?.links ?? [],
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
