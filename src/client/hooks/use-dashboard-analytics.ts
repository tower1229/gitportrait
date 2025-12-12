
import useSWR from "swr";
import { useAuth } from "./use-auth";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

// Dashboard分析数据Hook
export function useDashboardAnalytics() {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR(
    isAuthenticated && user?.id ? "/api/dashboard/analytics" : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  return {
    data,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}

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
