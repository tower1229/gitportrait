/**
 * AnalysisHeader Component
 *
 * Header area for AI Analysis section.
 * Displays data version label and regenerate button.
 * Shows remaining quota below the header.
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useQuota } from "@/hooks/use-quota";

interface AnalysisHeaderProps {
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  canRegenerate: boolean;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}

export function AnalysisHeader({
  analysisDataVersion,
  currentDataVersion,
  canRegenerate,
  isPro,
  isTriggering,
  onRegenerate,
}: AnalysisHeaderProps) {
  const { t } = useTranslation();
  const { quota, isLoading: quotaLoading } = useQuota();

  // Check if data version is outdated
  const isOutdated =
    analysisDataVersion &&
    currentDataVersion &&
    analysisDataVersion !== currentDataVersion;

  // Get analysis quota info
  const analysisQuota = quota?.aiAnalysis;
  const showUpgrade = analysisQuota && !analysisQuota.canAnalyze && !isPro;

  return (
    <div className="space-y-3">
      {/* Header row: Data version label and regenerate button */}
      <div className="flex items-center justify-between gap-4">
        {/* Data version label */}
        <div className="flex-1">
          {analysisDataVersion && (
            <div className="text-xs text-base-content/50">
              {t("analysis.dataVersion", "Analysis based on")}:{" "}
              <span className="font-mono text-primary/70">
                {analysisDataVersion}
              </span>
              {isOutdated && (
                <span className="ml-2 text-warning">
                  ({t("analysis.outdated", "Outdated")})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Regenerate button */}
        {onRegenerate && (
          <div
            className={
              !canRegenerate && !isTriggering ? "tooltip tooltip-left" : ""
            }
            data-tip={
              !canRegenerate && !isTriggering
                ? t(
                  "analysis.quotaExhaustedTooltip",
                  "Free analysis quota exhausted. Upgrade to Pro for more!"
                )
                : ""
            }
          >
            <button
              className="btn btn-outline btn-primary btn-sm"
              onClick={onRegenerate}
              disabled={!canRegenerate || isTriggering}
            >
              {isTriggering ? (
                <>
                  <span className="loading loading-spinner loading-xs"></span>
                  {t("analysis.regenerating", "Regenerating...")}
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  {t("analysis.regenerateAnalysis", "Regenerate Analysis")}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Quota Info */}
      <div className="flex items-center justify-center gap-1.5 text-sm">
        <span className="text-base-content/50">
          {t("analysis.quota", "Quota")}:
        </span>
        {quotaLoading ? (
          <span className="text-base-content/30">...</span>
        ) : analysisQuota ? (
          <span>
            {isPro ? (
              <>
                <span className="text-primary font-medium">
                  {analysisQuota.monthlyRemaining}
                </span>
                <span className="text-base-content/40">/mo</span>
                {analysisQuota.lifetimeRemaining > 0 && (
                  <>
                    <span className="text-base-content/30"> + </span>
                    <span className="text-success font-medium">
                      {analysisQuota.lifetimeRemaining}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span className="text-primary font-medium">
                {analysisQuota.lifetimeRemaining}
              </span>
            )}
          </span>
        ) : (
          <span className="text-base-content/30">-</span>
        )}
        {showUpgrade && (
          <Link
            to="/subscription"
            className="text-xs text-primary hover:underline ml-1"
          >
            {t("cta.upgradePro", "Upgrade")}
          </Link>
        )}
      </div>
    </div>
  );
}

