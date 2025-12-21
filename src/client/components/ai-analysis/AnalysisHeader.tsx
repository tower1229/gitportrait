/**
 * AnalysisHeader Component
 *
 * Header area for AI Analysis section.
 * Displays data version label and regenerate button.
 */

import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";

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

  // Check if data version is outdated
  const isOutdated =
    analysisDataVersion &&
    currentDataVersion &&
    analysisDataVersion !== currentDataVersion;

  return (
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

      {/* Regenerate button (Pro only) */}
      {isPro && onRegenerate && (
        <button
          className="btn btn-outline btn-sm"
          onClick={onRegenerate}
          disabled={!canRegenerate || isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("analysis.regenerating", "Regenerating...")}
            </>
          ) : canRegenerate ? (
            <>
              <RefreshCw className="w-4 h-4" />
              {t("analysis.regenerate", "Regenerate")}
            </>
          ) : (
            <>{t("analysis.quotaExhausted", "Quota exhausted")}</>
          )}
        </button>
      )}
    </div>
  );
}

