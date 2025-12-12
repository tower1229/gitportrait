
import { useEffect, useState } from "react";
import { LeaderboardClient } from "./LeaderboardClient";
import { LeaderboardErrorBoundary } from "./LeaderboardErrorBoundary";
import { LeaderboardSkeleton } from "./LeaderboardSkeleton";

interface LeaderboardData {
  leaderboard: any[];
  currentUser: any;
  totalUsers: number;
  lastUpdated: string;
}

export function LeaderboardClientWrapper() {
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchLeaderboard() {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch("/api/leaderboard");
        if (!response.ok) {
          throw new Error("Failed to fetch leaderboard data");
        }

        const leaderboardData = (await response.json()) as LeaderboardData;
        setData(leaderboardData);
      } catch (err) {
        console.error("Error loading leaderboard:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchLeaderboard();
  }, []);

  if (loading) {
    return <LeaderboardSkeleton />;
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
        totalUsers={data.totalUsers}
        lastUpdated={data.lastUpdated}
      />
    </LeaderboardErrorBoundary>
  );
}
