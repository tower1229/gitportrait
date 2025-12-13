import useSWR from "swr";
import { Link } from "react-router-dom";
import { Trophy, ArrowRight } from "lucide-react";
import { fetcher, swrConfigs } from "@/lib/swr-config";

interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string | null;
  userId: string;
  avatarUrl: string;
  contributionScore: number;
  contributionGrade: string;
}

interface LeaderboardTopResponse {
  success: boolean;
  topUsers: LeaderboardEntry[];
  lastUpdated: string;
}

export function LeaderboardPreview() {
  const { data, error, isLoading } = useSWR<LeaderboardTopResponse>(
    "/api/leaderboard/top?limit=5",
    fetcher,
    {
      ...swrConfigs.default,
      dedupingInterval: 60_000,
    }
  );

  const topUsers = data?.topUsers ?? [];

  return (
    <section className="py-16 relative">
      <div className="container-modern">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 mb-3">
              <Trophy className="h-5 w-5 text-primary" />
              <span className="badge badge-outline">Public</span>
            </div>
            <h2 className="title-section mb-2 text-primary">Top ranks today</h2>
            <p className="text-neutral-content max-w-2xl">
              See who’s trending and how your contribution score stacks up.
            </p>
          </div>

          <Link to="/leaderboard" className="btn btn-outline">
            View leaderboard
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </div>

        <div className="card bg-base-200/40 backdrop-blur-sm border border-base-300">
          <div className="card-body p-0">
            {isLoading ? (
              <div className="p-6">
                <div className="flex items-center gap-3">
                  <span className="loading loading-spinner loading-md text-primary"></span>
                  <span className="text-base-content/70">
                    Loading top ranks…
                  </span>
                </div>
              </div>
            ) : error ? (
              <div className="p-6">
                <div className="alert alert-error alert-soft">
                  <span>Failed to load leaderboard preview.</span>
                </div>
              </div>
            ) : topUsers.length === 0 ? (
              <div className="p-6">
                <div className="alert alert-info alert-soft">
                  <span>
                    No leaderboard data yet. Generate a card to join the
                    rankings.
                  </span>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-base-300">
                {topUsers.map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center gap-4 p-4 hover:bg-base-100/40 transition-colors"
                  >
                    <div className="w-8 text-center font-bold text-primary">
                      #{u.rank}
                    </div>
                    <div className="avatar">
                      <div className="w-10 rounded-full border border-base-300">
                        <img src={u.avatarUrl} alt={u.username} />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">
                        {u.displayName || u.username}
                      </div>
                      <div className="text-sm text-base-content/60 truncate">
                        @{u.username}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-primary tabular-nums">
                        {u.contributionScore.toLocaleString()}
                      </div>
                      <div className="text-xs text-base-content/60">
                        Grade {u.contributionGrade}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="px-6 py-4 border-t border-base-300 text-xs text-base-content/60 flex items-center justify-between">
              <span>Rankings are public by default (opt-out available).</span>
              {data?.lastUpdated ? (
                <span className="tabular-nums">
                  Updated {new Date(data.lastUpdated).toLocaleString()}
                </span>
              ) : (
                <span />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


