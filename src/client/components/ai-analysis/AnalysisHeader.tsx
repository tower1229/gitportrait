/**
 * AnalysisHeader Component
 *
 * Header area for AI Analysis section.
 * Displays data version label and regenerate button.
 * Shows remaining quota below the header.
 */

import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";

interface AnalysisHeaderProps {
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  analyzerStale?: boolean;
  canRegenerate: boolean;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}

export function AnalysisHeader({
  analysisDataVersion,
  currentDataVersion,
  analyzerStale = false,
  canRegenerate,
  isPro,
  isTriggering,
  onRegenerate,
}: AnalysisHeaderProps) {
  const { t } = useTranslation();

  // Check if data version is outdated
  const isOutdated =
    analyzerStale ||
    (analysisDataVersion &&
      currentDataVersion &&
      analysisDataVersion !== currentDataVersion);

  // Tooltip when regenerate is disabled
  const quotaBlockedTooltip = !isPro
    ? t("analysis.proOnlyTooltip", "AI Analysis is a Pro feature. Upgrade to unlock.")
    : t("analysis.quotaExhaustedTooltip", "Analysis quota exhausted. Resets with your next billing period.");

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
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
            !canRegenerate && !isTriggering ? quotaBlockedTooltip : ""
          }
        >
          <button
            className="btn btn-ghost btn-sm text-base-content/70 hover:text-base-content"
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
  );
}

