/**
 * PRD-03: CheckMyRankButton component
 * Shows user's rank if authenticated, prompts sign in otherwise
 * Follows PRD principle: no auto-OAuth, user click triggers login
 */
import { useState } from "react";
import { Trophy, LogIn, AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import { useAuth } from "../../hooks/use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";

interface MyRankResponse {
  data: {
    rank: number;
    grade: string;
    updatedAt: string;
  };
}

interface CheckMyRankButtonProps {
  className?: string;
}

export function CheckMyRankButton({ className = "" }: CheckMyRankButtonProps) {
  const { isAuthenticated, isLoading: authLoading, signIn } = useAuth();
  const { t } = useTranslation();
  const [showRank, setShowRank] = useState(false);

  // Only fetch if authenticated and user clicked to show rank
  const shouldFetch = isAuthenticated && showRank;

  const { data, error, isLoading } = useSWR<MyRankResponse>(
    shouldFetch ? "/api/leaderboard/me" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: false,
    }
  );

  const handleClick = () => {
    if (!isAuthenticated) {
      signIn();
    } else {
      setShowRank(true);
    }
  };

  // If authenticated and showing rank
  if (isAuthenticated && showRank) {
    if (isLoading) {
      return (
        <div
          className={`flex items-center gap-2 px-4 py-2 bg-base-200 rounded-lg ${className}`}
        >
          <span className="loading loading-spinner loading-sm text-primary"></span>
          <span className="text-sm">
            {t("leaderboard.myRank.loading", "Checking your rank...")}
          </span>
        </div>
      );
    }

    if (error) {
      // Parse error message - could be opt-out or no data
      const isOptedOut = error.message?.includes("opted out");
      const noData = error.message?.includes("No contribution data");

      return (
        <div
          className={`flex items-center gap-2 px-4 py-3 bg-base-200 rounded-lg ${className}`}
        >
          <AlertCircle className="h-5 w-5 text-warning" />
          <div className="text-sm">
            {isOptedOut
              ? t("leaderboard.myRank.optedOut", "You've opted out of leaderboard")
              : noData
                ? t("leaderboard.myRank.notRanked", "You're not ranked yet")
                : t("leaderboard.error", "Unable to load rankings")}
          </div>
        </div>
      );
    }

    if (data?.data) {
      return (
        <div
          className={`flex items-center gap-4 px-4 py-3 bg-gradient-to-r from-primary/10 to-secondary/10 border border-primary/20 rounded-lg ${className}`}
        >
          <div className="flex items-center gap-2">
            <Trophy className="h-6 w-6 text-primary" />
            <div>
              <div className="text-lg font-bold text-primary">
                {t("leaderboard.myRank.rank", "Rank #{{rank}}", {
                  rank: data.data.rank,
                })}
              </div>
              <div className="text-xs text-base-content/60">
                {t("leaderboard.myRank.grade", "Grade: {{grade}}", {
                  grade: data.data.grade,
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }
  }

  // Default: show button to check rank or sign in
  return (
    <button
      onClick={handleClick}
      disabled={authLoading}
      className={`btn btn-outline ${className}`}
    >
      {authLoading ? (
        <span className="loading loading-spinner loading-sm"></span>
      ) : isAuthenticated ? (
        <>
          <Trophy className="h-4 w-4" />
          {t("leaderboard.cta.checkMyRank", "Check My Rank")}
        </>
      ) : (
        <>
          <LogIn className="h-4 w-4" />
          {t("leaderboard.cta.signInToCheck", "Sign in to check your rank")}
        </>
      )}
    </button>
  );
}

