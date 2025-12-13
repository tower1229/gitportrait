/**
 * PRD-03: LeaderboardPreview component for Home page
 * Displays Top N users with CTAs for View Leaderboard and Check My Rank
 * CTA Redesign: Replaced GenerateMine with CheckMyRank for semantic correctness
 */
import useSWR from "swr";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import { CheckMyRankButton } from "./CheckMyRankButton";

/** PRD-03 API response format */
interface LeaderboardPreviewItem {
  username: string;
  avatarUrl: string;
  rank: number;
  grade: string;
  shareUrl?: string;
}

/** Note: fetcher auto-unwraps the outer `data` field, so this is the unwrapped response */
interface LeaderboardPreviewResponse {
  items: LeaderboardPreviewItem[];
}

export function LeaderboardPreview() {
  const { t } = useTranslation();

  const { data, error, isLoading } = useSWR<LeaderboardPreviewResponse>(
    "/api/leaderboard/preview?limit=10",
    fetcher,
    {
      ...swrConfigs.default,
      dedupingInterval: 60_000,
    }
  );

  const items = data?.items ?? [];

  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* Header - unified style with other sections */}
        <div className="text-center mb-16">
          <h2 className="title-section mb-4 text-primary">
            {t("leaderboard.preview.title", "Developer Rankings")}
          </h2>
          <p className="text-neutral-content max-w-2xl mx-auto">
            {t(
              "leaderboard.preview.subtitle",
              "See how top developers rank on GitPortrait"
            )}
          </p>
        </div>

        {/* Leaderboard Preview Card */}
        <div className="card bg-base-200/40 backdrop-blur-sm border border-base-300">
          <div className="card-body p-0">
            {isLoading ? (
              <div className="p-6">
                <div className="flex items-center gap-3">
                  <span className="loading loading-spinner loading-md text-primary"></span>
                  <span className="text-base-content/70">
                    {t("leaderboard.loading", "Loading top ranks…")}
                  </span>
                </div>
              </div>
            ) : error ? (
              <div className="p-6">
                <div className="alert alert-warning alert-soft">
                  <span>{t("leaderboard.error", "Unable to load rankings")}</span>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="p-6">
                <div className="alert alert-info alert-soft">
                  <Sparkles className="h-5 w-5" />
                  <span>
                    {t(
                      "leaderboard.empty",
                      "No rankings available yet. Be the first!"
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-base-300">
                {items.map((u) => (
                  <Link
                    key={u.username}
                    to={u.shareUrl || `/leaderboard`}
                    className="flex items-center gap-4 p-4 hover:bg-base-100/40 transition-colors cursor-pointer"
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
                      <div className="font-semibold truncate">@{u.username}</div>
                    </div>
                    <div className="text-right">
                      <div className="badge badge-primary badge-outline">
                        {t("leaderboard.grade", "Grade")} {u.grade}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            <div className="px-6 py-4 border-t border-base-300 text-xs text-base-content/60">
              <span>
                {t(
                  "leaderboard.optOutInfo",
                  "Rankings are public by default (opt-out available in Settings)."
                )}
              </span>
            </div>
          </div>
        </div>

        {/* CTA Buttons - below the card */}
        <div className="flex flex-wrap justify-center gap-3 mt-8">
          <Link to="/leaderboard" className="btn btn-outline">
            {t("leaderboard.cta.viewLeaderboard", "View Leaderboard")}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
          <CheckMyRankButton />
        </div>
      </div>
    </section>
  );
}


