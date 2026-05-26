/**
 * PRD-03: Leaderboard Page
 * Public page with CTAs for Check My Rank and Generate Mine
 * Error/empty states don't block CTAs per PRD requirements
 */
import { Suspense, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { apiGet } from "@/lib/api-client";
import { LeaderboardSkeleton } from "../components/leaderboard/LeaderboardSkeleton";
import { PageHeader } from "../components/admin/PageHeader";

// Leaderboard data types
interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string | null;
  userId: string;
  avatarUrl: string;
  contributionScore: number;
  contributionGrade: string;
}

interface LeaderboardResponse {
  success: boolean;
  leaderboard: LeaderboardEntry[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Simple Leaderboard Item component
function LeaderboardItem({ entry }: { entry: LeaderboardEntry }) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-4 p-4 border-b border-base-300 hover:bg-base-200/50 transition-colors">
      <div className="w-8 text-center font-bold text-primary">#{entry.rank}</div>
      <img
        src={entry.avatarUrl}
        alt={entry.username}
        className="w-10 h-10 rounded-full"
      />
      <div className="flex-1">
        <div className="font-semibold">
          {entry.displayName || entry.username}
        </div>
        <div className="text-sm text-neutral-content">@{entry.username}</div>
      </div>
      <div className="text-right">
        <div className="font-bold text-primary tabular-nums">
          {entry.contributionScore.toLocaleString()}
        </div>
        <div className="text-sm text-neutral-content">
          {t("leaderboard.grade", "Grade")} {entry.contributionGrade}
        </div>
      </div>
    </div>
  );
}

// Leaderboard List component with pagination
function LeaderboardList() {
  const { t } = useTranslation();
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchLeaderboard = async (pageNum: number, append = false) => {
    try {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      const data = await apiGet<LeaderboardResponse>(
        `/api/leaderboard?page=${pageNum}&limit=50`
      );

      if (append) {
        setLeaderboard((prev) => [...prev, ...data.leaderboard]);
      } else {
        setLeaderboard(data.leaderboard);
      }
      setTotalPages(data.pagination.totalPages);
      setPage(pageNum);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("leaderboard.error", "Unable to load rankings")
      );
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard(1);
  }, []);

  const handleLoadMore = () => {
    if (page < totalPages && !loadingMore) {
      fetchLeaderboard(page + 1, true);
    }
  };

  if (loading) {
    return <LeaderboardSkeleton />;
  }

  if (error) {
    return (
      <div className="p-8">
        <div className="alert alert-warning mb-4">
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (leaderboard.length === 0) {
    return (
      <div className="p-8">
        <div className="text-center text-neutral-content mb-4">
          {t("leaderboard.empty", "No rankings available yet. Be the first!")}
        </div>
      </div>
    );
  }

  return (
    <div>
      {leaderboard.map((entry) => (
        <LeaderboardItem key={entry.userId} entry={entry} />
      ))}

      {/* Load More */}
      {page < totalPages && (
        <div className="p-4 text-center border-t border-base-300">
          <button
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="btn btn-outline btn-sm"
          >
            {loadingMore ? (
              <span className="loading loading-spinner loading-sm"></span>
            ) : (
              t("leaderboard.loadMore", "Load More")
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const { t } = useTranslation();

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 font-sans">
      <div className="max-w-4xl mx-auto pt-24 pb-20 px-4">
        {/* Header */}
        <PageHeader 
          title={t("leaderboard.hero.title2", "Rankings")} 
          subtitle={t(
            "leaderboard.hero.subtitle",
            "Discover top developers and see how your contributions stack up against the community."
          )}
          align="center"
        />

        {/* Stats Preview */}
        <div className="flex justify-center items-center gap-8 text-sm text-base-content/70 mb-12">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-success rounded-full animate-pulse" />
            <span>{t("leaderboard.stats.live", "Live Rankings")}</span>
          </div>
          <div className="w-px h-4 bg-base-content/10" />
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-primary rounded-full" />
            <span>{t("leaderboard.stats.updated", "Updated Hourly")}</span>
          </div>
        </div>

        {/* Main Content */}
        <main className="pb-16">
          <div className="w-full">
            {/* Leaderboard List */}
            <div className="border-t border-base-content/10 pt-4">
              <Suspense fallback={<LeaderboardSkeleton />}>
                <LeaderboardList />
              </Suspense>
            </div>

            {/* Footer Info */}
            <div className="mt-12 text-center">
              <p className="text-sm text-base-content/60 max-w-xl mx-auto">
                {t(
                  "leaderboard.footer.info",
                  "Rankings are calculated using our multi-dimensional scoring algorithm, considering contribution quality, consistency, and community impact."
                )}
              </p>
              <div className="mt-4 text-xs text-base-content/40">
                {t(
                  "leaderboard.optOutInfo",
                  "Rankings are public by default (opt-out available in Settings)."
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
