/**
 * AnalysisManager Component
 *
 * Enhanced component for managing AI Analysis history and quota.
 * Displays analysis history list with rich information, quota usage, filters, and supports viewing analysis details.
 *
 * Reference: PortraitManager component design
 */

import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Brain,
  Eye,
  Trash2,
  RefreshCw,
  Check,
  AlertTriangle,
  Loader2,
  Calendar,
  Tag,
  Clock,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import type { AnalysisHistoryResponse, AnalysisHistoryItem } from "@/shared/types/ai/analysis";
import { isAnalysisInProgress } from "@/shared/types/ai/analysis";
import { AnalysisFilters } from "./AnalysisFilters";
import { AnalysisSummaryRow } from "./AnalysisSummaryRow";
import { ProFeatureLock } from "./ProFeatureLock";
import { GoToInsightsLink } from "./GoToInsightsLink";

interface AnalysisManagerProps {
  // Analysis history
  history?: AnalysisHistoryResponse | null;
  historyLoading?: boolean;
  historyError?: string | null;
  onRefreshHistory?: () => void;
  isPro?: boolean;
  // Quota
  quota?: {
    canAnalyze: boolean;
    lifetimeRemaining: number;
    monthlyRemaining: number;
    monthlyTotal?: number;
    isPro: boolean;
    displayText: string;
    showUpgrade?: boolean;
  } | null;
  quotaLoading?: boolean;
  // Actions
  onViewDetail?: (analysisId: string) => void;
  onDelete?: (analysisId: string) => Promise<boolean>;
}

/**
 * Get analysis status display
 */
function getAnalysisStatusDisplay(status: string, t: (key: string) => string) {
  if (isAnalysisInProgress(status as AnalysisHistoryItem["status"])) {
    return {
      icon: <Loader2 className="w-3 h-3 animate-spin" />,
      text: t("analysis.mySpace.analyzing"),
      className: "text-info",
    };
  }

  switch (status) {
    case "done":
      return {
        icon: <Check className="w-3 h-3" />,
        text: t("analysis.mySpace.done"),
        className: "text-success",
      };
    case "failed":
      return {
        icon: <AlertTriangle className="w-3 h-3" />,
        text: t("analysis.mySpace.failed"),
        className: "text-error",
      };
    case "idle":
    default:
      return {
        icon: <Clock className="w-3 h-3" />,
        text: t("analysis.mySpace.idle"),
        className: "text-base-content/50",
      };
  }
}

export function AnalysisManager({
  history,
  historyLoading = false,
  historyError = null,
  onRefreshHistory,
  quota,
  quotaLoading = false,
  isPro = false,
  onViewDetail,
  onDelete,
}: AnalysisManagerProps) {
  const { t } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const icon = <Brain className="w-5 h-5" />;

  // Use items directly from API response (already filtered on server)
  const analyses = history?.items ?? [];

  if (historyLoading) {
    return <ModuleSkeleton title="AI Analysis" icon={icon} lines={4} />;
  }

  if (historyError) {
    return (
      <ModuleError
        title="AI Analysis"
        icon={icon}
        message="Failed to load analysis history"
        onRetry={onRefreshHistory}
      />
    );
  }

  const handleDelete = async (analysisId: string) => {
    if (!onDelete) return;
    setDeletingId(analysisId);
    const success = await onDelete(analysisId);
    if (success) {
      toast.success(t("analysis.mySpace.deleted"));
      setConfirmDeleteId(null);
    } else {
      toast.error(t("analysis.mySpace.deleteFailed"));
    }
    setDeletingId(null);
  };

  const handleOpenDetail = (analysisId: string) => {
    onViewDetail?.(analysisId);
  };

  return (
    <ProFeatureLock
      isPro={isPro}
      featureLabel={t(
        "analysis.mySpace.proOnly",
        "AI Analysis is Pro-only. Upgrade to run new analysis."
      )}
    >
      <ModuleCard
        title={t("analysis.mySpace.title")}
        icon={icon}
        headerRight={
          <GoToInsightsLink
            labelKey="analysis.mySpace.goToInsights"
            descriptionKey="analysis.mySpace.goToInsightsDesc"
          />
        }
      >
      {/* Summary Row */}
      <AnalysisSummaryRow
        quota={quota ?? null}
        quotaLoading={quotaLoading}
        analyses={history?.items ?? []}
      />

      {/* Filters */}
      <div className="mt-4">
        <AnalysisFilters />
      </div>

      {/* List */}
      <div className="space-y-3 mt-4 max-h-96 overflow-y-auto">
        {!history || history.items.length === 0 ? (
          /* No data at all - show helpful empty state */
          <div className="text-center py-12">
            <div className="text-base-content/30 text-4xl mb-3">🧠</div>
            <p className="text-base-content/60 mb-2">
              {t("analysis.mySpace.noAnalysis")}
            </p>
            <p className="text-sm text-base-content/40 mb-4">
              {t("analysis.mySpace.goToInsightsDesc")}
            </p>
            {isPro ? (
              <Link
                to="/git-insights"
                className="btn btn-primary btn-sm"
              >
                {t("analysis.mySpace.goToInsights")}
              </Link>
            ) : (
              <Link
                to="/subscription"
                className="btn btn-warning btn-sm"
              >
                {t("cta.upgradePro", "Upgrade to Pro")}
              </Link>
            )}
          </div>
        ) : analyses.length === 0 ? (
          /* Has data but filtered out */
          <div className="text-center py-8">
            <p className="text-base-content/60">
              {t("analysis.mySpace.noMatching")}
            </p>
          </div>
        ) : (
          analyses.map((analysis) => {
            const statusDisplay = getAnalysisStatusDisplay(analysis.status, t);
            const isDeletingThis = deletingId === analysis.id;

            return (
              <div
                key={analysis.id}
                className="flex items-start gap-3 p-3 rounded-lg bg-base-300/50 hover:bg-base-300 transition-colors"
              >
                {/* Content */}
                <div className="flex-1 min-w-0">
                  {/* Final Text Preview */}
                  {analysis.finalTextPreview ? (
                    <p
                      className="text-sm line-clamp-2 cursor-pointer hover:text-primary transition-colors"
                      onClick={() => handleOpenDetail(analysis.id)}
                    >
                      {analysis.finalTextPreview}
                    </p>
                  ) : (
                    <p
                      className="text-sm text-base-content/50 cursor-pointer hover:text-primary transition-colors"
                      onClick={() => handleOpenDetail(analysis.id)}
                    >
                      {t("analysis.mySpace.inProgress")}
                    </p>
                  )}

                  {/* Status and Metadata */}
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <span
                      className={`flex items-center gap-1 text-xs ${statusDisplay.className}`}
                    >
                      {statusDisplay.icon}
                      {statusDisplay.text}
                    </span>
                    {analysis.pipelineVersion && analysis.pipelineVersion !== "unknown" && (
                      <span className="text-xs text-base-content/50 font-mono">
                        v{analysis.pipelineVersion}
                      </span>
                    )}
                    {analysis.analysisDataVersion && (
                      <span className="text-xs text-base-content/50">
                        {t("analysis.mySpace.data")}: {analysis.analysisDataVersion}
                      </span>
                    )}
                    <span className="text-xs text-base-content/50">
                      {new Date(analysis.createdAt).toLocaleDateString("en-US", {
                        month: "2-digit",
                        day: "2-digit",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {/* View */}
                  <button
                    onClick={() => handleOpenDetail(analysis.id)}
                    className="btn btn-ghost btn-xs"
                    title={t("analysis.mySpace.view")}
                  >
                    <Eye className="w-3 h-3" />
                  </button>

                  {/* Delete (Pro only — free tier is read-only) */}
                  {onDelete && isPro && (
                    <>
                      {confirmDeleteId === analysis.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDelete(analysis.id)}
                            disabled={isDeletingThis}
                            className="btn btn-error btn-xs"
                            title={t("analysis.mySpace.confirmDelete")}
                          >
                            {isDeletingThis ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Check className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="btn btn-ghost btn-xs"
                            title={t("analysis.mySpace.cancel")}
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(analysis.id)}
                          disabled={isDeletingThis}
                          className="btn btn-ghost btn-xs text-error hover:text-error"
                          title={t("analysis.mySpace.delete")}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </ModuleCard>
    </ProFeatureLock>
  );
}
