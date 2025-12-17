/**
 * PortraitSummaryRow Component (PRD-08)
 *
 * Summary row for AI Portraits Manager showing:
 * - Quota information (monthly/lifetime remaining)
 * - In-progress task count
 * - Currently pinned portrait thumbnail
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { QuotaInfo, PortraitHistoryItem } from "../../hooks/use-portrait";

interface PortraitSummaryRowProps {
  quota: QuotaInfo | null;
  quotaLoading: boolean;
  portraits: PortraitHistoryItem[];
  pinnedPortrait: PortraitHistoryItem | null;
  onOpenPinned?: () => void;
}

export function PortraitSummaryRow({
  quota,
  quotaLoading,
  portraits,
  pinnedPortrait,
  onOpenPinned,
}: PortraitSummaryRowProps) {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  // Calculate in-progress count from portraits
  const inProgressCount = portraits.filter(
    (p) =>
      p.analysisStatus === "generating" || p.imageStatus === "generating"
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-6 text-sm">
      {/* Quota Info */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {isZh ? "配额" : "Quota"}:
        </span>
        {quotaLoading ? (
          <span className="text-base-content/30">...</span>
        ) : quota ? (
          <span>
            {quota.isPro ? (
              <>
                <span className="text-primary font-medium">{quota.monthlyRemaining}</span>
                <span className="text-base-content/40">/mo</span>
                {quota.lifetimeRemaining > 0 && (
                  <>
                    <span className="text-base-content/30"> + </span>
                    <span className="text-success font-medium">{quota.lifetimeRemaining}</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-primary font-medium">{quota.lifetimeRemaining}</span>
            )}
          </span>
        ) : (
          <span className="text-base-content/30">-</span>
        )}
        {quota?.showUpgrade && (
          <Link
            to="/subscription"
            className="text-xs text-primary hover:underline ml-1"
          >
            {isZh ? "升级" : "Upgrade"}
          </Link>
        )}
      </div>

      {/* Divider */}
      <span className="text-base-content/20">|</span>

      {/* In Progress */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {isZh ? "进行中" : "Running"}:
        </span>
        <span className={inProgressCount > 0 ? "text-info font-medium" : "text-base-content/30"}>
          {inProgressCount}
        </span>
      </div>

      {/* Divider */}
      <span className="text-base-content/20">|</span>

      {/* Pinned */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {isZh ? "置顶" : "Pinned"}:
        </span>
        {pinnedPortrait ? (
          <button
            onClick={onOpenPinned}
            className="text-secondary hover:text-secondary/80 font-medium truncate max-w-[120px] flex items-center gap-0.5 transition-colors"
          >
            <span className="truncate">
              {isZh && pinnedPortrait.taglineZh
                ? pinnedPortrait.taglineZh.slice(0, 15)
                : pinnedPortrait.tagline.slice(0, 15)}
              ...
            </span>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </button>
        ) : (
          <span className="text-base-content/30">
            {isZh ? "无" : "None"}
          </span>
        )}
      </div>
    </div>
  );
}

