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
import { AnalysisFilters } from "./AnalysisFilters";
import { AnalysisSummaryRow } from "./AnalysisSummaryRow";
import { useAnalysisManagerStore, matchesAnalysisFilters } from "../../stores/analysis-manager-store";

interface AnalysisManagerProps {
  // Analysis history
  history?: AnalysisHistoryResponse | null;
  historyLoading?: boolean;
  historyError?: string | null;
  onRefreshHistory?: () => void;
  // Quota
  quota?: {
    canAnalyze: boolean;
    lifetimeRemaining: number;
    monthlyRemaining: number;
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
function getAnalysisStatusDisplay(status: string, isZh?: boolean) {
  switch (status) {
    case "generating":
    case "analyzer":
    case "insight":
    case "gaze":
    case "writer":
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: isZh ? "分析中" : "Analyzing",
        className: "text-info",
      };
    case "done":
      return {
        icon: <Check className="w-3 h-3" />,
        text: isZh ? "已完成" : "Done",
        className: "text-success",
      };
    case "failed":
      return {
        icon: <AlertTriangle className="w-3 h-3" />,
        text: isZh ? "失败" : "Failed",
        className: "text-error",
      };
    case "idle":
    default:
      return {
        icon: <Clock className="w-3 h-3" />,
        text: isZh ? "待处理" : "Idle",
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
  onViewDetail,
  onDelete,
}: AnalysisManagerProps) {
  const { i18n } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const icon = <Brain className="w-5 h-5" />;
  const isZh = i18n.language?.startsWith("zh");

  // Get filters from store
  const {
    statusFilter,
    timeRangeFilter,
    searchQuery,
  } = useAnalysisManagerStore();

  // Filter analyses
  const filteredAnalyses = useMemo(() => {
    if (!history?.items) return [];
    return history.items.filter((a) =>
      matchesAnalysisFilters(a, {
        statusFilter,
        timeRangeFilter,
        searchQuery,
      })
    );
  }, [history?.items, statusFilter, timeRangeFilter, searchQuery]);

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
      toast.success(isZh ? "已删除" : "Deleted");
      setConfirmDeleteId(null);
    } else {
      toast.error(isZh ? "删除失败" : "Failed to delete");
    }
    setDeletingId(null);
  };

  const handleOpenDetail = (analysisId: string) => {
    onViewDetail?.(analysisId);
  };

  return (
    <ModuleCard title={isZh ? "AI 分析管理" : "AI Analysis"} icon={icon}>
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
              {isZh ? "还没有 AI 分析" : "No AI analysis yet"}
            </p>
            <p className="text-sm text-base-content/40 mb-4">
              {isZh
                ? "前往 Git Insights 页面，分析你的 GitHub 数据"
                : "Go to Git Insights to analyze your GitHub data"}
            </p>
            <Link
              to="/git-insights"
              className="btn btn-primary btn-sm"
            >
              {isZh ? "前往 Insights" : "Go to Insights"}
            </Link>
          </div>
        ) : filteredAnalyses.length === 0 ? (
          /* Has data but filtered out */
          <div className="text-center py-8">
            <p className="text-base-content/60">
              {isZh ? "没有匹配的分析" : "No matching analyses"}
            </p>
          </div>
        ) : (
          filteredAnalyses.map((analysis) => {
            const statusDisplay = getAnalysisStatusDisplay(analysis.status, isZh);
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
                      {isZh ? "分析进行中..." : "Analysis in progress..."}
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
                        {isZh ? "数据版本" : "Data"}: {analysis.analysisDataVersion}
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
                    title={isZh ? "查看" : "View"}
                  >
                    <Eye className="w-3 h-3" />
                  </button>

                  {/* Delete */}
                  {onDelete && (
                    <>
                      {confirmDeleteId === analysis.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDelete(analysis.id)}
                            disabled={isDeletingThis}
                            className="btn btn-error btn-xs"
                            title={isZh ? "确认删除" : "Confirm delete"}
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
                            title={isZh ? "取消" : "Cancel"}
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(analysis.id)}
                          disabled={isDeletingThis}
                          className="btn btn-ghost btn-xs text-error hover:text-error"
                          title={isZh ? "删除" : "Delete"}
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
  );
}
