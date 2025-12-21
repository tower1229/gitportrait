/**
 * PortraitManager Component
 *
 * Independent component for managing AI Portrait Draw (image generation only).
 * Displays portrait history, quota, and supports image generation actions.
 *
 * PRD-08: This is the NEW independent module, separate from AI Analysis.
 * Only shows image generation status, not analysis status.
 */

import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Sparkles,
  Image,
  Copy,
  Trash2,
  Download,
  Eye,
  RefreshCw,
  Check,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import type { PortraitHistoryItem, QuotaInfo } from "../../hooks/use-portrait";
import { PortraitFilters } from "./PortraitFilters";
import { PortraitSummaryRow } from "./PortraitSummaryRow";
import { usePortraitManagerStore, matchesFilters } from "../../stores/portrait-manager-store";

interface PortraitManagerProps {
  portraits: PortraitHistoryItem[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  quota?: QuotaInfo | null;
  quotaLoading?: boolean;
  onDelete?: (portraitId: string) => Promise<boolean>;
  onGenerateImage?: (portraitId: string) => Promise<boolean>;
  onOpenDetail?: (portraitId: string) => void;
  canGenerate?: boolean;
  isGenerating?: boolean;
}

/**
 * Get image status display (only image generation status, no analysis)
 */
function getImageStatusDisplay(status: string, isZh?: boolean) {
  switch (status) {
    case "generating":
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: isZh ? "生成中" : "Generating",
        className: "text-info",
      };
    case "done":
      return {
        icon: <Check className="w-3 h-3" />,
        text: isZh ? "已生成" : "Done",
        className: "text-success",
      };
    case "failed":
      return {
        icon: <AlertTriangle className="w-3 h-3" />,
        text: isZh ? "失败" : "Failed",
        className: "text-error",
      };
    case "not_generated":
    default:
      return {
        icon: <Image className="w-3 h-3" />,
        text: isZh ? "未生成" : "Not generated",
        className: "text-base-content/50",
      };
  }
}

export function PortraitManager({
  portraits,
  isLoading,
  error,
  onRetry,
  quota,
  quotaLoading = false,
  onDelete,
  onGenerateImage,
  onOpenDetail,
  canGenerate = false,
  isGenerating = false,
}: PortraitManagerProps) {
  const { i18n } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const icon = <Sparkles className="w-5 h-5" />;
  const isZh = i18n.language?.startsWith("zh");

  // Get filters from store
  const {
    statusFilter,
    assetFilter,
    timeRangeFilter,
    searchQuery,
  } = usePortraitManagerStore();

  // Filter portraits
  const filteredPortraits = useMemo(() => {
    return (portraits || []).filter((p) =>
      matchesFilters(p, {
        statusFilter,
        assetFilter,
        timeRangeFilter,
        searchQuery,
      })
    );
  }, [portraits, statusFilter, assetFilter, timeRangeFilter, searchQuery]);

  if (isLoading) {
    return <ModuleSkeleton title="AI Portraits" icon={icon} lines={4} />;
  }

  if (error) {
    return (
      <ModuleError
        title="AI Portraits"
        icon={icon}
        message="Failed to load portraits"
        onRetry={onRetry}
      />
    );
  }


  const handleDelete = async (portraitId: string) => {
    if (!onDelete) return;
    setDeletingId(portraitId);
    const success = await onDelete(portraitId);
    if (success) {
      toast.success(isZh ? "已删除" : "Deleted");
      setConfirmDeleteId(null);
    } else {
      toast.error(isZh ? "删除失败" : "Failed to delete");
    }
    setDeletingId(null);
  };

  const handleGenerate = async (portraitId: string) => {
    if (!onGenerateImage) return;
    setGeneratingId(portraitId);
    const success = await onGenerateImage(portraitId);
    if (success) {
      toast.success(isZh ? "开始生成图片" : "Image generation started");
    } else {
      toast.error(isZh ? "生成失败" : "Failed to generate");
    }
    setGeneratingId(null);
  };

  const handleDownload = (portrait: PortraitHistoryItem) => {
    if (!portrait.imageUrl) return;
    const link = document.createElement("a");
    link.href = portrait.imageUrl;
    link.download = `portrait-${portrait.portraitId}.png`;
    link.click();
  };

  const handleCopy = async (portrait: PortraitHistoryItem) => {
    if (!portrait.imageUrl) return;
    try {
      await navigator.clipboard.writeText(portrait.imageUrl);
      toast.success(isZh ? "已复制" : "Copied");
    } catch {
      toast.error(isZh ? "复制失败" : "Failed to copy");
    }
  };

  const handleOpenDetail = (portraitId: string) => {
    onOpenDetail?.(portraitId);
  };

  const isDeleting = deletingId !== null;

  return (
    <ModuleCard title={isZh ? "AI 画像管理" : "AI Portraits"} icon={icon}>
      {/* Summary Row */}
      <PortraitSummaryRow
        quota={quota ?? null}
        quotaLoading={quotaLoading}
        portraits={portraits}
      />

      {/* Filters */}
      <div className="mt-4">
        <PortraitFilters />
      </div>

      {/* List */}
      <div className="space-y-3 mt-4 max-h-96 overflow-y-auto">
        {portraits.length === 0 ? (
          /* No data at all - show helpful empty state */
          <div className="text-center py-12">
            <div className="text-base-content/30 text-4xl mb-3">✨</div>
            <p className="text-base-content/60 mb-2">
              {isZh ? "还没有 AI 画像" : "No AI portraits yet"}
            </p>
            <p className="text-sm text-base-content/40 mb-4">
              {isZh
                ? "前往 Git Insights 页面，分析你的 GitHub 数据并生成专属画像"
                : "Go to Git Insights to analyze your GitHub data and generate your unique portrait"}
            </p>
            <Link
              to="/git-insights"
              className="btn btn-primary btn-sm"
            >
              {isZh ? "前往 Insights" : "Go to Insights"}
            </Link>
          </div>
        ) : filteredPortraits.length === 0 ? (
          /* Has data but filtered out */
          <div className="text-center py-8">
            <p className="text-base-content/60">
              {isZh ? "没有匹配的画像" : "No matching portraits"}
            </p>
          </div>
        ) : (
          filteredPortraits.map((portrait) => {
            const imageDisplay = getImageStatusDisplay(
              portrait.imageStatus || "not_generated",
              isZh
            );
            const isDeletingThis = deletingId === portrait.portraitId;
            const isGeneratingThis = generatingId === portrait.portraitId;
            const canGenerateThis =
              portrait.hasAnalysis &&
              !portrait.hasImage &&
              canGenerate &&
              !isGenerating;

            return (
              <div
                key={portrait.portraitId}
                className="flex items-start gap-3 p-3 rounded-lg bg-base-300/50 hover:bg-base-300 transition-colors"
              >
                {/* Thumbnail */}
                <div
                  className="w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-base-300 cursor-pointer hover:ring-2 hover:ring-primary transition-all"
                  onClick={() => handleOpenDetail(portrait.portraitId)}
                >
                  {portrait.imageUrl ? (
                    <img
                      src={portrait.imageUrl}
                      alt={
                        isZh && portrait.taglineZh
                          ? portrait.taglineZh
                          : portrait.tagline
                      }
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-base-content/30">
                      <Image className="w-6 h-6" />
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <p
                    className="text-sm line-clamp-2 cursor-pointer hover:text-primary transition-colors"
                    onClick={() => handleOpenDetail(portrait.portraitId)}
                  >
                    {isZh && portrait.taglineZh
                      ? portrait.taglineZh
                      : portrait.tagline}
                  </p>

                  {/* Image Status Only (No Analysis Status) */}
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <span
                      className={`flex items-center gap-1 text-xs ${imageDisplay.className}`}
                    >
                      {imageDisplay.icon}
                      {imageDisplay.text}
                    </span>
                    <span className="text-xs text-base-content/50">
                      {new Date(portrait.createdAt).toLocaleDateString("en-US", {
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
                    onClick={() => handleOpenDetail(portrait.portraitId)}
                    className="btn btn-ghost btn-xs"
                    title={isZh ? "查看" : "View"}
                  >
                    <Eye className="w-3 h-3" />
                  </button>

                  {/* Generate (if has analysis but no image) */}
                  {canGenerateThis && (
                    <button
                      onClick={() => handleGenerate(portrait.portraitId)}
                      disabled={isGeneratingThis}
                      className="btn btn-ghost btn-xs"
                      title={isZh ? "生成图片" : "Generate image"}
                    >
                      {isGeneratingThis ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                    </button>
                  )}


                  {/* Download */}
                  {portrait.imageUrl && (
                    <button
                      onClick={() => handleDownload(portrait)}
                      className="btn btn-ghost btn-xs"
                      title={isZh ? "下载" : "Download"}
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  )}

                  {/* Copy */}
                  {portrait.imageUrl && (
                    <button
                      onClick={() => handleCopy(portrait)}
                      className="btn btn-ghost btn-xs"
                      title={isZh ? "复制" : "Copy"}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}

                  {/* Delete */}
                  {onDelete && (
                    <>
                      {confirmDeleteId === portrait.portraitId ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDelete(portrait.portraitId)}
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
                          onClick={() => setConfirmDeleteId(portrait.portraitId)}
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
