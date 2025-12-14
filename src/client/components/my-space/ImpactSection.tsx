/**
 * ImpactSection Component
 *
 * PRD-07: Results area showing PV Summary.
 * - Total PV with large number display
 * - Top 1-3 links by PV
 */

import { Eye, TrendingUp } from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import type { ShareLinkPvData } from "../../hooks/use-share-stats";

interface ImpactSectionProps {
  // PV Stats
  totalPv: number;
  topLinks: ShareLinkPvData[];
  pvLoading: boolean;
  pvError: Error | null;
  onRefreshPv: () => void;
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


export function ImpactSection({
  totalPv,
  topLinks,
  pvLoading,
  pvError,
  onRefreshPv,
}: ImpactSectionProps) {
  return (
    <div className="grid grid-cols-1 gap-4">
      {/* PV Summary Card */}
      <PVSummaryCard
        totalPv={totalPv}
        topLinks={topLinks}
        isLoading={pvLoading}
        error={pvError}
        onRetry={onRefreshPv}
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

