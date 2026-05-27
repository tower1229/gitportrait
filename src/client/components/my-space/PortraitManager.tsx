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
import { ProFeatureLock } from "./ProFeatureLock";
import { GoToInsightsLink } from "./GoToInsightsLink";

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
  isPro?: boolean;
}

/**
 * Get image status display (only image generation status, no analysis)
 */
function getImageStatusDisplay(status: string, t: (key: string) => string) {
  switch (status) {
    case "generating":
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: t("portrait.mySpace.generating"),
        className: "text-info",
      };
    case "done":
      return {
        icon: <Check className="w-3 h-3" />,
        text: t("portrait.mySpace.done"),
        className: "text-success",
      };
    case "failed":
      return {
        icon: <AlertTriangle className="w-3 h-3" />,
        text: t("portrait.mySpace.failed"),
        className: "text-error",
      };
    case "not_generated":
    default:
      return {
        icon: <Image className="w-3 h-3" />,
        text: t("portrait.mySpace.notGenerated"),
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
  isPro = false,
}: PortraitManagerProps) {
  const { t } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const icon = <Sparkles className="w-5 h-5" />;

  // Use portraits directly from API response (already filtered on server)
  const portraitList = portraits || [];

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
      toast.success(t("portrait.mySpace.deleted"));
      setConfirmDeleteId(null);
    } else {
      toast.error(t("portrait.mySpace.deleteFailed"));
    }
    setDeletingId(null);
  };

  const handleGenerate = async (portraitId: string) => {
    if (!onGenerateImage) return;
    setGeneratingId(portraitId);
    const success = await onGenerateImage(portraitId);
    if (success) {
      toast.success(t("portrait.mySpace.generationStarted"));
    } else {
      toast.error(t("portrait.mySpace.generationFailed"));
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
      toast.success(t("portrait.mySpace.copied"));
    } catch {
      toast.error(t("portrait.mySpace.copyFailed"));
    }
  };

  const handleOpenDetail = (portraitId: string) => {
    onOpenDetail?.(portraitId);
  };

  const isDeleting = deletingId !== null;

  return (
    <ProFeatureLock
      isPro={isPro}
      featureLabel={t(
        "portrait.mySpace.proOnly",
        "AI Portrait is Pro-only. Upgrade to generate new portraits."
      )}
    >
      <ModuleCard
        title={t("portrait.mySpace.title")}
        icon={icon}
        headerRight={
          <GoToInsightsLink
            labelKey="portrait.mySpace.goToInsights"
            descriptionKey="portrait.mySpace.goToInsightsDesc"
          />
        }
      >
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
              {t("portrait.mySpace.noPortraits")}
            </p>
            <p className="text-sm text-base-content/40 mb-4">
              {t("portrait.mySpace.goToInsightsDesc")}
            </p>
            <Link
              to={isPro ? "/git-insights" : "/subscription"}
              className={`btn btn-sm ${isPro ? "btn-primary" : "btn-warning"}`}
            >
              {isPro
                ? t("portrait.mySpace.goToInsights")
                : t("cta.upgradePro", "Upgrade to Pro")}
            </Link>
          </div>
        ) : portraitList.length === 0 ? (
          /* Has data but filtered out */
          <div className="text-center py-8">
            <p className="text-base-content/60">
              {t("portrait.mySpace.noMatching")}
            </p>
          </div>
        ) : (
          portraitList.map((portrait) => {
            const imageDisplay = getImageStatusDisplay(
              portrait.status,
              t
            );
            const isDeletingThis = deletingId === portrait.portraitId;
            const isGeneratingThis = generatingId === portrait.portraitId;
            const canGenerateThis =
              isPro &&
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
                      alt={portrait.tagline}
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
                    {portrait.tagline}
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
                    title={t("portrait.mySpace.view")}
                  >
                    <Eye className="w-3 h-3" />
                  </button>

                  {/* Generate (if has analysis but no image) */}
                  {canGenerateThis && (
                    <button
                      onClick={() => handleGenerate(portrait.portraitId)}
                      disabled={isGeneratingThis}
                      className="btn btn-ghost btn-xs"
                      title={t("portrait.mySpace.generateImage")}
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
                      title={t("portrait.mySpace.download")}
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  )}

                  {/* Copy */}
                  {portrait.imageUrl && (
                    <button
                      onClick={() => handleCopy(portrait)}
                      className="btn btn-ghost btn-xs"
                      title={t("portrait.mySpace.copy")}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}

                  {/* Delete */}
                  {onDelete && isPro && (
                    <>
                      {confirmDeleteId === portrait.portraitId ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDelete(portrait.portraitId)}
                            disabled={isDeletingThis}
                            className="btn btn-error btn-xs"
                            title={t("portrait.mySpace.confirmDelete")}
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
                            title={t("portrait.mySpace.cancel")}
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(portrait.portraitId)}
                          disabled={isDeletingThis}
                          className="btn btn-ghost btn-xs text-error hover:text-error"
                          title={t("portrait.mySpace.delete")}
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
