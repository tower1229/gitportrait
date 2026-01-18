/**
 * Share Stats Hook
 *
 * PRD-01: PV Tracking & Share Stats
 * Fetches user's share link statistics including PV data.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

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

export interface UseShareStatsResult {
  stats: ShareStatsData | undefined;
  totalPv: number;
  topLinks: ShareLinkPvData[];
  links: ShareLinkWithPv[];
  error: Error | undefined;
  isLoading: boolean;
  refresh: () => void;
  isAuthenticated: boolean;
}

export function useShareStats(): UseShareStatsResult {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<ShareStatsData>(
    isAuthenticated && user?.id ? "/api/share/stats" : null,
    fetcher,
    swrConfigs.shareStats
  );

  return {
    stats: data,
    totalPv: data?.totalPv ?? 0,
    topLinks: data?.topLinks ?? [],
    links: data?.links ?? [],
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
