
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import type { LeaderboardItemProps } from "@/types/core/leaderboard";

export function LeaderboardItem({
  item,
  index,
  isCurrentUser,
}: LeaderboardItemProps) {
  const [prevRank, setPrevRank] = useState(item.rank);
  const [rankChange, setRankChange] = useState(0);

  // Ensure contributionScore is always treated as a number
  const score =
    typeof item.contributionScore === "number" ? item.contributionScore : 0;

  useEffect(() => {
    if (prevRank !== item.rank) {
      setRankChange(prevRank - item.rank);
      setPrevRank(item.rank);
    }
  }, [item.rank, prevRank]);

  // Get rank change indicator with enhanced animations
  const getRankChangeIcon = () => {
    if (rankChange > 0) {
      return (
        <motion.div
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex items-center gap-1 text-xs text-success font-mono"
        >
          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M3.293 9.707a1 1 0 010-1.414l6-6a1 1 0 011.414 0l6 6a1 1 0 01-1.414 1.414L11 5.414V17a1 1 0 11-2 0V5.414L4.707 9.707a1 1 0 01-1.414 0z"
              clipRule="evenodd"
            />
          </svg>
          <span>{rankChange}</span>
        </motion.div>
      );
    } else if (rankChange < 0) {
      return (
        <motion.div
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex items-center gap-1 text-xs text-destructive font-mono"
        >
          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M16.707 10.293a1 1 0 010 1.414l-6 6a1 1 0 01-1.414 0l-6-6a1 1 0 111.414-1.414L9 14.586V3a1 1 0 012 0v11.586l4.293-4.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
          <span>{Math.abs(rankChange)}</span>
        </motion.div>
      );
    }
    return null;
  };

  // Enhanced rank styling with podium effects
  const getRankDisplay = (rank: number) => {
    if (rank === 1) {
      return (
        <div className="relative">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-black font-bold text-sm shadow-lg">
            {rank}
          </div>
          <div className="absolute -top-1 -right-1 w-3 h-3">
            <svg
              className="w-full h-full text-yellow-400"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
          </div>
        </div>
      );
    } else if (rank === 2) {
      return (
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-gray-300 to-gray-500 flex items-center justify-center text-black font-bold text-sm shadow-lg">
          {rank}
        </div>
      );
    } else if (rank === 3) {
      return (
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-600 to-amber-800 flex items-center justify-center text-white font-bold text-sm shadow-lg">
          {rank}
        </div>
      );
    }
    return (
      <div className="w-8 h-8 rounded-full bg-base-100 border border-gray-600 flex items-center justify-center text-primary font-mono text-sm">
        {rank}
      </div>
    );
  };

  // Grade badge styling
  const getGradeBadge = (grade: string) => {
    const gradeColors: Record<string, string> = {
      "S+": "from-purple-500 to-pink-500",
      S: "from-blue-500 to-purple-500",
      "A+": "from-green-500 to-blue-500",
      A: "from-yellow-500 to-green-500",
      "B+": "from-orange-500 to-yellow-500",
      B: "from-red-500 to-orange-500",
    };

    const gradientClass = gradeColors[grade] || "from-gray-500 to-gray-600";

    return (
      <div
        className={`inline-flex items-center px-2 py-1 rounded-md bg-gradient-to-r ${gradientClass} text-white text-xs font-bold shadow-sm`}
      >
        {grade}
      </div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.4,
        delay: index * 0.05,
        ease: [0.4, 0, 0.2, 1],
      }}
      className={`group relative grid grid-cols-12 gap-4 px-6 py-4 items-center transition-all duration-300 hover:bg-base-100 ${isCurrentUser
          ? "bg-gradient-to-r from-orange-start/10 to-orange-end/5 border-l-2 border-orange-start"
          : "hover:bg-base-100/50"
        }`}
    >
      {/* Hover glow effect */}
      <div className="absolute inset-0 bg-gradient-to-r from-orange-start/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

      {/* Rank Column */}
      <div className="col-span-1 flex flex-col items-center gap-1 relative z-10">
        {getRankDisplay(item.rank)}
        {rankChange !== 0 && getRankChangeIcon()}
      </div>

      {/* User Info Column */}
      <div className="col-span-6 sm:col-span-5 flex items-center gap-3 relative z-10">
        {/* Avatar with glow effect for top 3 */}
        <div
          className={`relative ${item.rank <= 3
              ? "ring-2 ring-offset-2 ring-offset-bg-secondary"
              : ""
            } ${item.rank === 1
              ? "ring-yellow-400"
              : item.rank === 2
                ? "ring-gray-300"
                : item.rank === 3
                  ? "ring-amber-600"
                  : ""
            } rounded-full`}
        >
          <div className="w-10 h-10 rounded-full overflow-hidden relative">
            <img
              src={item.avatarUrl}
              alt={item.username}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
            />
          </div>
          {isCurrentUser && (
            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-orange-500 rounded-full border-2 border-bg-secondary flex items-center justify-center">
              <svg
                className="w-2 h-2 text-white"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
          )}
        </div>

        {/* User Details */}
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-primary truncate group-hover:text-orange-start transition-colors">
              {item.username}
            </span>
            {item.rank <= 3 && (
              <div className="flex-shrink-0">
                {item.rank === 1 && <span className="text-xs">👑</span>}
                {item.rank === 2 && <span className="text-xs">🥈</span>}
                {item.rank === 3 && <span className="text-xs">🥉</span>}
              </div>
            )}
          </div>
          {item.displayName && (
            <span className="text-xs text-base-content/70 truncate">
              {item.displayName}
            </span>
          )}
        </div>
      </div>

      {/* Score Column */}
      <div className="col-span-3 text-right relative z-10">
        <div className="data-display text-primary group-hover:text-orange-start transition-colors">
          {score.toLocaleString("zh-CN")}
        </div>
        <div className="text-xs text-base-content/70 font-mono">分</div>
      </div>

      {/* Grade Column (Hidden on mobile) */}
      <div className="col-span-2 text-right hidden sm:block relative z-10">
        {getGradeBadge(item.contributionGrade)}
      </div>

      {/* Mobile Grade (Visible on mobile) */}
      <div className="col-span-2 text-right sm:hidden relative z-10">
        <div className="text-xs text-primary">
          {getGradeBadge(item.contributionGrade)}
        </div>
      </div>
    </motion.div>
  );
}
