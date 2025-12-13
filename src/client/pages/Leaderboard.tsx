/**
 * PRD-03: Leaderboard Page
 * Public page with CTAs for Check My Rank and Generate Mine
 * Error/empty states don't block CTAs per PRD requirements
 */
import { Suspense, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { apiGet } from "@/lib/api-client";
import { LeaderboardSkeleton } from "../components/leaderboard/LeaderboardSkeleton";
import { CheckMyRankButton } from "../components/leaderboard/CheckMyRankButton";
import { GenerateMineButton } from "../components/auth/GenerateMineButton";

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
        {/* CTA still visible on error per PRD */}
        <div className="flex justify-center gap-4">
          <GenerateMineButton variant="primary" />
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
        {/* CTA still visible on empty per PRD */}
        <div className="flex justify-center gap-4">
          <GenerateMineButton variant="primary" />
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
    <div className="min-h-screen bg-base-100">
      {/* Hero Section */}
      <section className="relative pt-24 pb-12 overflow-hidden">
        {/* Tech Grid Background */}
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, rgba(255, 107, 53, 0.1) 1px, transparent 0)`,
            backgroundSize: "24px 24px",
          }}
        />

        {/* Geometric Accent */}
        <div className="absolute top-32 left-1/2 transform -translate-x-1/2 w-16 h-1 bg-gradient-to-r from-primary to-accent rounded-full opacity-60" />

        <div className="container mx-auto px-6 text-center relative z-10">
          {/* Main Title */}
          <h1 className="title-hero mb-4">
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              {t("leaderboard.hero.title1", "Developer")}
            </span>{" "}
            <span className="text-primary">
              {t("leaderboard.hero.title2", "Rankings")}
            </span>
          </h1>

          {/* Subtitle */}
          <p className="text-neutral-content max-w-2xl mx-auto mb-8">
            {t(
              "leaderboard.hero.subtitle",
              "Discover top developers and see how your contributions stack up against the community."
            )}
          </p>

          {/* PRD-03: CTA Buttons - always visible */}
          <div className="flex flex-wrap justify-center gap-4 mb-8">
            <CheckMyRankButton />
            <GenerateMineButton variant="outline" size="md" />
          </div>

          {/* Stats Preview */}
          <div className="flex justify-center items-center gap-8 text-sm text-base-content/70">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span>{t("leaderboard.stats.live", "Live Rankings")}</span>
            </div>
            <div className="w-px h-4 bg-base-300" />
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-blue-500 rounded-full" />
              <span>{t("leaderboard.stats.updated", "Updated Hourly")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="container mx-auto px-6 pb-16">
        <div className="max-w-5xl mx-auto">
          {/* Leaderboard Card */}
          <div className="border border-base-300 rounded-xl shadow-2xl overflow-hidden relative bg-base-100">
            {/* Subtle top accent */}
            <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent opacity-50" />

            <Suspense fallback={<LeaderboardSkeleton />}>
              <LeaderboardList />
            </Suspense>
          </div>

          {/* Footer Info */}
          <div className="mt-8 text-center">
            <p className="text-sm text-base-content/70">
              {t(
                "leaderboard.footer.info",
                "Rankings are calculated using our multi-dimensional scoring algorithm, considering contribution quality, consistency, and community impact."
              )}
            </p>
            <div className="mt-4 text-xs text-base-content/60">
              {t(
                "leaderboard.optOutInfo",
                "Rankings are public by default (opt-out available in Settings)."
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
