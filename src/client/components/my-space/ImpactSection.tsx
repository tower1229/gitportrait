/**
 * ImpactSection Component
 *
 * PRD-07: Results area showing PV Summary and Leaderboard Snapshot.
 * - Total PV with large number display
 * - Top 1-3 links by PV
 * - User's rank and grade on leaderboard
 */

import {
  BarChart3,
  Trophy,
  Eye,
  TrendingUp,
  AlertCircle,
  RefreshCw,
  EyeOff,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import type { ShareLinkPvData } from "../../hooks/use-share-stats";
import type { LeaderboardStatus } from "../../hooks/use-leaderboard-me";

interface ImpactSectionProps {
  // PV Stats
  totalPv: number;
  topLinks: ShareLinkPvData[];
  pvLoading: boolean;
  pvError: Error | null;
  onRefreshPv: () => void;

  // Leaderboard
  rank: number | null;
  grade: string | null;
  leaderboardStatus: LeaderboardStatus;
  leaderboardLoading: boolean;
  leaderboardError: Error | null;
  onRefreshLeaderboard: () => void;
}

/**
 * Format large numbers with K/M suffix
 */
function formatNumber(num: number): string {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1) + "M";
  }
  if (num >= 1000) {
    return (num / 1000).toFixed(1) + "K";
  }
  return num.toString();
}

/**
 * Get grade badge color
 */
function getGradeBadgeClass(grade: string): string {
  switch (grade.toUpperCase()) {
    case "S":
      return "badge-primary";
    case "A":
      return "badge-secondary";
    case "B":
      return "badge-accent";
    case "C":
      return "badge-info";
    case "D":
      return "badge-warning";
    default:
      return "badge-ghost";
  }
}

export function ImpactSection({
  totalPv,
  topLinks,
  pvLoading,
  pvError,
  onRefreshPv,
  rank,
  grade,
  leaderboardStatus,
  leaderboardLoading,
  leaderboardError,
  onRefreshLeaderboard,
}: ImpactSectionProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* PV Summary Card */}
      <PVSummaryCard
        totalPv={totalPv}
        topLinks={topLinks}
        isLoading={pvLoading}
        error={pvError}
        onRetry={onRefreshPv}
      />

      {/* Leaderboard Snapshot Card */}
      <LeaderboardCard
        rank={rank}
        grade={grade}
        status={leaderboardStatus}
        isLoading={leaderboardLoading}
        error={leaderboardError}
        onRetry={onRefreshLeaderboard}
      />
    </div>
  );
}

// =================================================================
// PV Summary Card
// =================================================================

interface PVSummaryCardProps {
  totalPv: number;
  topLinks: ShareLinkPvData[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}

function PVSummaryCard({
  totalPv,
  topLinks,
  isLoading,
  error,
  onRetry,
}: PVSummaryCardProps) {
  const icon = <Eye className="w-5 h-5" />;

  if (isLoading) {
    return <ModuleSkeleton title="Page Views" icon={icon} lines={3} />;
  }

  if (error) {
    return (
      <ModuleError
        title="Page Views"
        icon={icon}
        message="Failed to load stats"
        onRetry={onRetry}
      />
    );
  }

  if (totalPv === 0 && topLinks.length === 0) {
    return (
      <ModuleEmpty
        title="Page Views"
        icon={icon}
        message="No views yet. Share your card to get started!"
        action={{ label: "Create Card", href: "/git-card" }}
      />
    );
  }

  return (
    <ModuleCard title="Page Views" icon={icon}>
      {/* Total PV */}
      <div className="flex items-baseline gap-2 mt-2">
        <span className="text-4xl font-bold text-primary">
          {formatNumber(totalPv)}
        </span>
        <span className="text-base-content/60 text-sm">total views</span>
      </div>

      {/* Top Links */}
      {topLinks.length > 0 && (
        <div className="mt-4">
          <div className="text-sm text-base-content/70 mb-2 flex items-center gap-1">
            <TrendingUp className="w-4 h-4" />
            Top Links
          </div>
          <div className="space-y-2">
            {topLinks.map((link, index) => (
              <div
                key={link.linkId}
                className="flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="badge badge-ghost badge-sm w-6 text-center">
                    #{index + 1}
                  </span>
                  <span className="text-base-content/70 truncate max-w-32">
                    {link.linkToken}
                  </span>
                </div>
                <span className="font-medium">{formatNumber(link.pvTotal)} views</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </ModuleCard>
  );
}

// =================================================================
// Leaderboard Card
// =================================================================

interface LeaderboardCardProps {
  rank: number | null;
  grade: string | null;
  status: LeaderboardStatus;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}

function LeaderboardCard({
  rank,
  grade,
  status,
  isLoading,
  error,
  onRetry,
}: LeaderboardCardProps) {
  const icon = <Trophy className="w-5 h-5" />;

  if (isLoading) {
    return <ModuleSkeleton title="Leaderboard" icon={icon} lines={2} />;
  }

  if (error) {
    return (
      <ModuleError
        title="Leaderboard"
        icon={icon}
        message="Failed to load rank"
        onRetry={onRetry}
      />
    );
  }

  // Handle special states
  if (status === "no_data") {
    return (
      <ModuleEmpty
        title="Leaderboard"
        icon={icon}
        message="Generate a card to appear on the leaderboard"
        action={{ label: "Create Card", href: "/git-card" }}
      />
    );
  }

  if (status === "hidden") {
    return (
      <ModuleCard title="Leaderboard" icon={icon}>
        <div className="flex items-center gap-2 text-base-content/60 mt-2">
          <EyeOff className="w-4 h-4" />
          <span>Hidden from leaderboard</span>
        </div>
        <a href="/setting" className="link link-primary text-sm mt-2 inline-block">
          Change in Settings
        </a>
      </ModuleCard>
    );
  }

  return (
    <ModuleCard title="Leaderboard" icon={icon}>
      <div className="flex items-center gap-4 mt-2">
        {/* Rank */}
        <div className="flex items-baseline gap-1">
          <span className="text-3xl font-bold">#{rank}</span>
        </div>

        {/* Grade Badge */}
        {grade && (
          <div className={`badge ${getGradeBadgeClass(grade)} badge-lg font-bold`}>
            {grade}
          </div>
        )}
      </div>

      <a
        href="/leaderboard"
        className="link link-primary text-sm mt-3 inline-flex items-center gap-1"
      >
        <BarChart3 className="w-4 h-4" />
        View full leaderboard
      </a>
    </ModuleCard>
  );
}

