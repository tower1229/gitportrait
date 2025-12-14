
import useSWR from "swr";
import { LeaderboardClient } from "./LeaderboardClient";
import { LeaderboardErrorBoundary } from "./LeaderboardErrorBoundary";

interface LeaderboardResponse {
  success: boolean;
  leaderboard: any[];
  currentUser: any;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  lastUpdated: string;
}

const fetcher = (url: string): Promise<LeaderboardResponse> =>
  fetch(url).then((res) => res.json());

export default function LeaderboardList() {
  const { data, error, isLoading } = useSWR<LeaderboardResponse>(
    "/api/leaderboard",
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  if (isLoading) {
    return (
      <div className="text-center py-16">
        <div className="loading loading-spinner loading-lg"></div>
        <p className="mt-4 text-base-content/70">Loading leaderboard...</p>
      </div>
    );
  }

  if (error || !data?.success) {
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
          Unable to Load Rankings
        </h3>
        <p className="text-primary">
          We&apos;re having trouble loading the leaderboard right now. Please
          try again later.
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
