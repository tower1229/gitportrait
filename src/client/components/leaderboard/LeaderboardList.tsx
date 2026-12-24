import useSWR from "swr";
import { LeaderboardClient } from "./LeaderboardClient";
import { LeaderboardErrorBoundary } from "./LeaderboardErrorBoundary";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import type { LeaderboardItem, CurrentUser } from "@/types";

/**
 * Full leaderboard API response
 */
interface LeaderboardResponse {
  leaderboard: LeaderboardItem[];
  currentUser?: CurrentUser;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  lastUpdated: string;
}

export default function LeaderboardList() {
  const { data, error, isLoading } = useSWR<LeaderboardResponse>(
    "/api/leaderboard",
    fetcher,
    swrConfigs.default
  );

  if (isLoading) {
    return (
      <div className="text-center py-16">
        <div className="loading loading-spinner loading-lg"></div>
        <p className="mt-4 text-base-content/70">正在加载排行榜…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="text-center py-16">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-base-100 border border-base-300 flex items-center justify-center">
          <svg
            className="w-8 h-8 text-destructive"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
            />
          </svg>
        </div>
        <h3 className="title-card text-primary mb-2">
          排行榜加载失败
        </h3>
        <p className="text-primary">
          暂时无法获取排名，请稍后重试。
        </p>
      </div>
    );
  }

  return (
    <LeaderboardErrorBoundary>
      <LeaderboardClient
        leaderboard={data.leaderboard}
        currentUser={data.currentUser}
        totalUsers={data.pagination.total}
        lastUpdated={String(data.lastUpdated)}
      />
    </LeaderboardErrorBoundary>
  );
}
