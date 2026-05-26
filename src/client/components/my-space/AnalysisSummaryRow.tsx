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
import { isAiQuotaProOnly } from "@/shared/types/quota-api";
import { formatProAiQuotaRemaining } from "@/lib/format-ai-quota";

interface AnalysisQuotaInfo {
  canAnalyze: boolean;
  lifetimeRemaining: number;
  monthlyRemaining: number;
  monthlyTotal?: number;
  isPro: boolean;
  proOnly?: boolean;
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
  const { t } = useTranslation();

  // Calculate in-progress count from analyses
  const inProgressCount = analyses.filter(
    (a) => a.status === "generating"
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-6 text-sm">
      {/* Quota Info */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {t("analysis.mySpace.quota")}:
        </span>
        {quotaLoading ? (
          <span className="text-base-content/30">...</span>
        ) : quota ? (
          <span>
            {quota.isPro && !isAiQuotaProOnly(quota) ? (
              <>
                <span className="text-primary font-medium">
                  {formatProAiQuotaRemaining(quota)}
                </span>
                <span className="text-base-content/40">
                  {t("analysis.mySpace.quotaRemaining", "left/mo")}
                </span>
              </>
            ) : (
              <span className="text-base-content/50">
                {t("analysis.mySpace.proOnly", "Pro only")}
              </span>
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
            {t("analysis.mySpace.upgrade")}
          </Link>
        )}
      </div>

      {/* Divider */}
      <span className="text-base-content/20">|</span>

      {/* In Progress */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {t("analysis.mySpace.running")}:
        </span>
        <span className={inProgressCount > 0 ? "text-info font-medium" : "text-base-content/30"}>
          {inProgressCount}
        </span>
      </div>
    </div>
  );
}

