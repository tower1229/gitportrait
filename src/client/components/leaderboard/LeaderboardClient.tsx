
import { LeaderboardItem } from "./LeaderboardItem";
import { CurrentUserRank } from "./CurrentUserRank";
import type { LeaderboardClientProps } from "@/types/core/leaderboard";

export function LeaderboardClient({
  leaderboard,
  currentUser,
  totalUsers,
  lastUpdated,
}: LeaderboardClientProps) {
  const formattedLastUpdated = new Date(lastUpdated).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  return (
    <div className="relative">
      {/* Header Section with Stats */}
      <div className="bg-base-100 border-b border-base-300 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          {/* Total Participants */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span className="font-mono text-sm text-base-content/70">
                ACTIVE
              </span>
            </div>
            <div className="w-px h-4 bg-border-light" />
            <div className="flex items-center gap-2">
              <span className="metric-number-small text-primary">
                {totalUsers.toLocaleString()}
              </span>
              <span className="text-sm text-neutral-content">developers</span>
            </div>
          </div>

          {/* Last Updated */}
          <div className="flex items-center gap-2 text-sm text-neutral-content">
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span>Updated {formattedLastUpdated}</span>
          </div>
        </div>
      </div>

      {/* Table Header */}
      <div className=" border-b border-base-300 px-6 py-3">
        <div className="grid grid-cols-12 gap-4 items-center">
          <div className="col-span-1 text-center">
            <span className="tech-label text-base-content/70">Rank</span>
          </div>
          <div className="col-span-6 sm:col-span-5">
            <span className="tech-label text-base-content/70">Developer</span>
          </div>
          <div className="col-span-3 text-right">
            <span className="tech-label text-base-content/70">Score</span>
          </div>
          <div className="col-span-2 text-right hidden sm:block">
            <span className="tech-label text-base-content/70">Grade</span>
          </div>
        </div>
      </div>

      {/* Leaderboard Content */}
      <div className="divide-y divide-border-light">
        {leaderboard.length > 0 ? (
          <>
            {leaderboard.map((item, index: number) => (
              <LeaderboardItem
                key={item.userId}
                item={item}
                index={index}
                isCurrentUser={item.userId === currentUser?.userId}
              />
            ))}

            {currentUser &&
              !leaderboard.some(
                (item) => item.userId === currentUser.userId
              ) && (
                <>
                  {/* Separator for current user */}
                  <div className="relative py-4">
                    <div className="absolute inset-0 flex items-center px-6">
                      <div className="flex-1 border-t border-dashed border-gray-600" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className=" px-3 text-xs text-base-content/70 font-mono">
                        YOUR RANK
                      </span>
                    </div>
                  </div>
                  <CurrentUserRank currentUser={currentUser} />
                </>
              )}
          </>
        ) : (
          <div className="text-center py-16">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-base-100 border border-base-300 flex items-center justify-center">
              <svg
                className="w-8 h-8 text-base-content/70"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
            </div>
            <h3 className="title-card text-primary mb-2">No Rankings Yet</h3>
            <p className="text-neutral-content text-primary">
              Be the first to make your code glow and claim the top spot!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
