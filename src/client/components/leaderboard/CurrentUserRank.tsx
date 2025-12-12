
import { motion } from "framer-motion";

type CurrentUserRankProps = {
  currentUser: {
    rank: number;
    userId: string;
    username: string;
    displayName?: string;
    avatarUrl: string;
    contributionScore: number;
    contributionGrade: string;
  };
};

export function CurrentUserRank({ currentUser }: CurrentUserRankProps) {
  // Ensure contributionScore is always treated as a number
  const score =
    typeof currentUser.contributionScore === "number"
      ? currentUser.contributionScore
      : 0;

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
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.5,
        delay: 0.3,
        ease: [0.4, 0, 0.2, 1],
      }}
      className="relative bg-gradient-to-r from-orange-start/20 to-orange-end/10 border-2 border-orange-start/50 rounded-lg mx-6 mb-4 overflow-hidden"
    >
      {/* Animated background glow */}
      <div className="absolute inset-0 bg-gradient-to-r from-orange-start/10 to-orange-end/5 animate-pulse" />

      {/* Top accent line */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-orange-start to-orange-end" />

      {/* Content */}
      <div className="relative grid grid-cols-12 gap-4 px-6 py-4 items-center">
        {/* Rank with special styling */}
        <div className="col-span-1 flex flex-col items-center gap-1">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-start to-orange-end flex items-center justify-center text-white font-bold text-sm shadow-lg relative">
            {currentUser.rank}
            {/* Pulsing ring */}
            <div className="absolute inset-0 rounded-full border-2 border-orange-start animate-ping opacity-30" />
          </div>
          <span className="text-xs font-mono text-orange-start font-semibold">
            YOU
          </span>
        </div>

        {/* User Info */}
        <div className="col-span-6 sm:col-span-5 flex items-center gap-3">
          {/* Avatar with special glow */}
          <div className="relative">
            <div className="w-12 h-12 rounded-full overflow-hidden relative ring-2 ring-orange-start ring-offset-2 ring-offset-bg-secondary">
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.username}
                className="absolute inset-0 w-full h-full object-cover"
              />
            </div>
            {/* Status indicator */}
            <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-orange-500 rounded-full border-2 border-bg-secondary flex items-center justify-center">
              <svg
                className="w-3 h-3 text-white"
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
          </div>

          {/* User Details */}
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-primary truncate text-lg">
                {currentUser.username}
              </span>
              <div className="px-2 py-1 bg-orange-500/20 border border-orange-start/30 rounded-full">
                <span className="text-xs font-mono text-orange-start font-semibold">
                  YOUR RANK
                </span>
              </div>
            </div>
            {currentUser.displayName && (
              <span className="text-sm text-primary truncate">
                {currentUser.displayName}
              </span>
            )}
          </div>
        </div>

        {/* Score with enhanced styling */}
        <div className="col-span-3 text-right">
          <div className="data-display text-xl text-orange-start font-bold">
            {score.toLocaleString()}
          </div>
          <div className="text-xs text-base-content/70 font-mono">points</div>
        </div>

        {/* Grade Column (Hidden on mobile) */}
        <div className="col-span-2 text-right hidden sm:block">
          {getGradeBadge(currentUser.contributionGrade)}
        </div>

        {/* Mobile Grade (Visible on mobile) */}
        <div className="col-span-2 text-right sm:hidden">
          <div className="text-xs">
            {getGradeBadge(currentUser.contributionGrade)}
          </div>
        </div>
      </div>

      {/* Bottom message */}
      <div className="px-6 pb-3">
        <div className="text-center">
          <p className="text-xs text-base-content/70">
            🎉 Keep coding to climb higher in the rankings!
          </p>
        </div>
      </div>
    </motion.div>
  );
}
