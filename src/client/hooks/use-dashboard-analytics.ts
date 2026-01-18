/**
 * Dashboard Analytics Hook
 *
 * Fetches comprehensive analytics data for the user dashboard.
 */

import useSWR from "swr";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

export interface DashboardAnalyticsData {
  activityMetrics: {
    commits: number;
    pullRequests: number;
    issues: number;
    reviews: number;
    totalContributions: number;
    averagePerMonth: number;
  };
  influenceMetrics: {
    totalStars: number;
    totalForks: number;
    followers: number;
    publicRepos: number;
    starPerRepo: number;
    forkPerRepo: number;
    influenceScore: number;
  };
  diversityMetrics: {
    languageCount: number;
    contributedRepos: number;
    following: number;
    explorationScore: number;
    languageDistribution: {
      totalLanguages: number;
      primaryLanguage: string;
      topLanguages: Array<{ name: string; percentage: number }>;
    } | null;
  };
  timeMetrics: {
    accountAge: number;
    lastUpdate: number;
    avgCommitsPerDay: number;
    avgContributionsPerDay: number;
    activityLevel: string;
  };
  overallMetrics: {
    contributionScore: number;
    totalScore: number;
    rank: number | null;
    percentileRank: number;
    growthTrend: {
      percentage: number;
      trend: "up" | "down" | "stable";
    };
    strengthAreas: string[];
    improvementAreas: string[];
    nextMilestones: string[];
  };
  comparisonMetrics: {
    vsAverageUser: {
      commits: { user: number; average: number; ratio: number };
      stars: { user: number; average: number; ratio: number };
      followers: { user: number; average: number; ratio: number };
    };
    growthPotential: string;
    benchmarkStatus: string;
  };
}

/**
 * Hook return type
 */
export interface UseDashboardAnalyticsResult {
  data: DashboardAnalyticsData | undefined;
  error: Error | undefined;
  isLoading: boolean;
  refresh: () => void;
  isAuthenticated: boolean;
}

/**
 * Dashboard analytics data hook
 */
export function useDashboardAnalytics(): UseDashboardAnalyticsResult {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<DashboardAnalyticsData>(
    isAuthenticated && user?.id ? "/api/dashboard/analytics" : null,
    fetcher,
    swrConfigs.analytics
  );

  return {
    data,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
