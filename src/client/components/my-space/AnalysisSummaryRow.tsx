/**
 * AnalysisSummaryRow Component
 *
 * Summary row for AI Analysis Manager showing:
 * - Quota information (monthly/lifetime remaining)
 * - In-progress task count
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { AnalysisHistoryItem } from "@/shared/types/ai/analysis";

interface AnalysisQuotaInfo {
  canAnalyze: boolean;
  lifetimeRemaining: number;
  monthlyRemaining: number;
  isPro: boolean;
  displayText: string;
  showUpgrade?: boolean;
}

interface AnalysisSummaryRowProps {
  quota: AnalysisQuotaInfo | null;
  quotaLoading: boolean;
  analyses: AnalysisHistoryItem[];
}

export function AnalysisSummaryRow({
  quota,
  quotaLoading,
  analyses,
}: AnalysisSummaryRowProps) {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  // Calculate in-progress count from analyses
  const inProgressCount = analyses.filter(
    (a) => a.status === "generating"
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
    </div>
  );
}

