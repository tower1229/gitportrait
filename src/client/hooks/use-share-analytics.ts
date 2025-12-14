/**
 * Share Analytics Hook
 *
 * PRD-07 v1.1: PV Analysis Panel
 * Fetches analytics for PV trends, breakdown, and link drilldown.
 *
 * Supported range: 7d / 30d / 90d / 365d (no custom range)
 */

import useSWR from "swr";
import { useMemo } from "react";
import { useAuth } from "./use-auth";
import { apiGet } from "@/lib/api-client";

export type ShareAnalyticsRange = "7d" | "30d" | "90d" | "365d";

export interface ShareAnalyticsRangeInfo {
  fromUtc: string;
  toUtc: string;
  days: number;
}

export interface ShareAnalyticsSeriesPoint {
  dateUtc: string;
  pv: number;
}

export interface ShareAnalyticsBestLink {
  linkToken: string;
  pvTotal: number;
}

export interface ShareAnalyticsSummary {
  totalPv: number;
  prevTotalPv: number;
  changePct: number | null;
  activeLinksCount: number;
  bestLink: ShareAnalyticsBestLink | null;
}

export interface ShareAnalyticsTopLink {
  linkToken: string;
  pvTotal: number;
  sharePct: number;
  prevPvTotal: number;
  changePct: number | null;
}

export interface ShareAnalyticsLinkSummary {
  totalPv: number;
  prevTotalPv: number;
  changePct: number | null;
  last7dPv: number;
}

export interface ShareAnalyticsData {
  range: ShareAnalyticsRangeInfo;
  summary: ShareAnalyticsSummary;
  series: ShareAnalyticsSeriesPoint[];
  topLinks: ShareAnalyticsTopLink[];
  linkSeries?: ShareAnalyticsSeriesPoint[];
  linkSummary?: ShareAnalyticsLinkSummary;
}

interface UseShareAnalyticsParams {
  range?: ShareAnalyticsRange;
  linkToken?: string | null;
}

export interface UseShareAnalyticsResult {
  analytics: ShareAnalyticsData | null;
  isLoading: boolean;
  error: Error | null;
  refresh: () => void;
  isAuthenticated: boolean;
}

export function useShareAnalytics(
  params: UseShareAnalyticsParams = {}
): UseShareAnalyticsResult {
  const { user, isAuthenticated } = useAuth();

  const range = params.range ?? "30d";
  const linkToken = params.linkToken ?? undefined;

  const key = useMemo(() => {
    if (!isAuthenticated || !user?.id) return null;
    const sp = new URLSearchParams({ range });
    if (linkToken) sp.set("linkToken", linkToken);
    return `/api/share/analytics?${sp.toString()}`;
  }, [isAuthenticated, user?.id, range, linkToken]);

  const { data, error, isLoading, mutate } = useSWR<ShareAnalyticsData>(
    key,
    (url) => apiGet<ShareAnalyticsData>(url),
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  return {
    analytics: data ?? null,
    isLoading,
    error: error ?? null,
    refresh: () => mutate(),
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}


