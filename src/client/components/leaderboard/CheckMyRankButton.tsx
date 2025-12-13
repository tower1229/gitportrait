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

/** Note: fetcher auto-unwraps the outer `data` field */
interface MyRankResponse {
  rank: number;
  grade: string;
  updatedAt: string;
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
        <div className={`btn btn-outline ${className}`}>
          <span className="loading loading-spinner loading-sm"></span>
          <span>{t("leaderboard.myRank.loading", "Checking...")}</span>
        </div>
      );
    }

    if (error) {
      // Parse error message - could be opt-out or no data
      const isOptedOut = error.message?.includes("opted out");
      const noData = error.message?.includes("No contribution data");

      return (
        <div className={`btn btn-outline btn-warning ${className}`}>
          <AlertCircle className="h-4 w-4" />
          <span className="text-sm">
            {isOptedOut
              ? t("leaderboard.myRank.optedOut", "Opted out")
              : noData
                ? t("leaderboard.myRank.notRanked", "Not ranked yet")
                : t("leaderboard.error", "Error")}
          </span>
        </div>
      );
    }

    if (data) {
      return (
        <div className={`btn btn-outline btn-primary ${className}`}>
          <Trophy className="h-4 w-4" />
          <span>
            {t("leaderboard.myRank.rank", "Rank #{{rank}}", {
              rank: data.rank,
            })}
          </span>
          <span className="badge badge-primary badge-sm">
            {data.grade}
          </span>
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

