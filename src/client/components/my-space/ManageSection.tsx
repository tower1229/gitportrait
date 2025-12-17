/**
 * ManageSection Component
 *
 * PRD-07/PRD-08: Management area with Share Links and AI Portrait Manager.
 * - Share Links table (template type, PV, expiration, copy, revoke)
 * - AI Portrait Manager list (dual progress, actions, filters)
 */

import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Link2,
  Image,
  Copy,
  Trash2,
  Download,
  Pin,
  PinOff,
  Clock,
  RefreshCw,
  ExternalLink,
  Calendar,
  Palette,
  Sparkles,
  Eye,
  Brain,
  ImageIcon,
  AlertTriangle,
  Check,
  Loader2,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import { getDaysLeft, isExpiringSoon, type ShareLinkItem } from "../../hooks/use-share-links";
import type { PortraitHistoryItem, PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";
import { PortraitFilters } from "./PortraitFilters";
import { PortraitSummaryRow } from "./PortraitSummaryRow";
import { usePortraitManagerStore, matchesFilters } from "../../stores/portrait-manager-store";

interface ManageSectionProps {
  // Share Links
  links: ShareLinkItem[];
  linksLoading: boolean;
  linksError: Error | null;
  onRevokeLink: (token: string) => Promise<boolean>;
  isRevoking: boolean;
  onRefreshLinks: () => void;

  // Portrait History (PRD-08 extended)
  portraits: PortraitHistoryItem[];
  portraitsLoading: boolean;
  portraitsError: string | null;
  onPinPortrait: (portraitId: string, pinned: boolean) => Promise<boolean>;
  onRefreshPortraits: () => void;
  // PRD-08 新增
  quota?: QuotaInfo | null;
  quotaLoading?: boolean;
  pinnedPortrait?: PortraitHistoryItem | null;
  onDeletePortrait?: (portraitId: string) => Promise<boolean>;
  onGenerateImage?: (portraitId: string) => Promise<boolean>;
  onOpenDetail?: (portraitId: string) => void;
  canGenerate?: boolean;
  isGenerating?: boolean;
}

export function ManageSection({
  links,
  linksLoading,
  linksError,
  onRevokeLink,
  isRevoking,
  onRefreshLinks,
  portraits,
  portraitsLoading,
  portraitsError,
  onPinPortrait,
  onRefreshPortraits,
  // PRD-08 新增
  quota,
  quotaLoading = false,
  pinnedPortrait,
  onDeletePortrait,
  onGenerateImage,
  onOpenDetail,
  canGenerate = false,
  isGenerating = false,
}: ManageSectionProps) {
  return (
    <div className="space-y-4">
      {/* Share Links - Full Width */}
      <ShareLinksCard
        links={links}
        isLoading={linksLoading}
        error={linksError}
        onRevoke={onRevokeLink}
        isRevoking={isRevoking}
        onRetry={onRefreshLinks}
      />

      {/* AI Portraits Manager (PRD-08) */}
      <PortraitManagerCard
        portraits={portraits}
        isLoading={portraitsLoading}
        error={portraitsError}
        onPin={onPinPortrait}
        onRetry={onRefreshPortraits}
        quota={quota}
        quotaLoading={quotaLoading}
        pinnedPortrait={pinnedPortrait}
        onDelete={onDeletePortrait}
        onGenerateImage={onGenerateImage}
        onOpenDetail={onOpenDetail}
        canGenerate={canGenerate}
        isGenerating={isGenerating}
      />
    </div>
  );
}

// =================================================================
// Share Links Card
// =================================================================

interface ShareLinksCardProps {
  links: ShareLinkItem[];
  isLoading: boolean;
  error: Error | null;
  onRevoke: (token: string) => Promise<boolean>;
  isRevoking: boolean;
  onRetry: () => void;
}

function ShareLinksCard({
  links,
  isLoading,
  error,
  onRevoke,
  isRevoking,
  onRetry,
}: ShareLinksCardProps) {
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const icon = <Link2 className="w-5 h-5" />;

  if (isLoading) {
    return <ModuleSkeleton title="Share Links" icon={icon} lines={4} />;
  }

  if (error) {
    return (
      <ModuleError
        title="Share Links"
        icon={icon}
        message="Failed to load links"
        onRetry={onRetry}
      />
    );
  }

  if (links.length === 0) {
    return (
      <ModuleEmpty
        title="Share Links"
        icon={icon}
        message="No share links yet. Create a card to get started!"
        action={{ label: "Create Card", href: "/git-card" }}
      />
    );
  }

  const handleCopy = async (shareLink: string) => {
    try {
      await navigator.clipboard.writeText(shareLink);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Failed to copy");
    }
  };

  const handleRevoke = async (token: string) => {
    const success = await onRevoke(token);
    if (success) {
      setConfirmToken(null);
    }
  };

  /**
   * Format timestamp to locale date string
   */
  const formatDate = (timestamp: number | null | undefined): string => {
    // Validate input
    if (timestamp == null || typeof timestamp !== "number" || timestamp <= 0) {
      return "-";
    }
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) {
      return "-";
    }
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  return (
    <ModuleCard title="Share Links" icon={icon}>
      <div className="overflow-x-auto mt-2">
        <table className="table table-sm">
          <thead>
            <tr>
              <th>Template</th>
              <th>Created</th>
              <th>Updated</th>
              <th>Expires</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {links.map((link) => {
              const daysLeft = getDaysLeft(link.expiresAt);
              const expiringSoon = isExpiringSoon(link.expiresAt);

              return (
                <tr key={link.id}>
                  <td>
                    <span className="badge badge-ghost badge-sm capitalize">
                      {link.templateType}
                    </span>
                  </td>
                  <td>
                    <span className="text-sm flex items-center gap-1 text-base-content/70">
                      <Calendar className="w-3 h-3" />
                      {formatDate(link.createdAt)}
                    </span>
                  </td>
                  <td>
                    {(() => {
                      const updatedAt = link.backgroundUpdatedAt;
                      const formatted = formatDate(updatedAt);

                      if (formatted !== "-" && updatedAt != null) {
                        return (
                          <span className="text-sm flex items-center gap-1 text-base-content/70" title="Background updated">
                            <Palette className="w-3 h-3" />
                            {formatted}
                          </span>
                        );
                      }
                      return <span className="text-sm text-base-content/30">-</span>;
                    })()}
                  </td>
                  <td>
                    <span
                      className={`text-sm flex items-center gap-1 ${expiringSoon ? "text-warning font-medium" : "text-base-content/70"
                        }`}
                    >
                      <Clock className="w-3 h-3" />
                      {daysLeft > 0 ? `${daysLeft}d left` : "Expired"}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      {/* View */}
                      <a
                        href={link.shareLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-xs"
                        title="View"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      {/* Copy */}
                      <button
                        onClick={() => handleCopy(link.shareLink)}
                        className="btn btn-ghost btn-xs"
                        title="Copy"
                      >
                        <Copy className="w-3 h-3" />
                      </button>

                      {/* Revoke */}
                      {confirmToken === link.linkToken ? (
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleRevoke(link.linkToken)}
                            disabled={isRevoking}
                            className="btn btn-error btn-xs"
                          >
                            {isRevoking ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              "Confirm"
                            )}
                          </button>
                          <button
                            onClick={() => setConfirmToken(null)}
                            className="btn btn-ghost btn-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmToken(link.linkToken)}
                          className="btn btn-ghost btn-xs text-error"
                          title="Revoke"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </ModuleCard>
  );
}

// =================================================================
// Portrait Manager Card (PRD-08)
// =================================================================

interface PortraitManagerCardProps {
  portraits: PortraitHistoryItem[];
  isLoading: boolean;
  error: string | null;
  onPin: (portraitId: string, pinned: boolean) => Promise<boolean>;
  onRetry: () => void;
  // PRD-08 新增
  quota?: QuotaInfo | null;
  quotaLoading?: boolean;
  pinnedPortrait?: PortraitHistoryItem | null;
  onDelete?: (portraitId: string) => Promise<boolean>;
  onGenerateImage?: (portraitId: string) => Promise<boolean>;
  onOpenDetail?: (portraitId: string) => void;
  canGenerate?: boolean;
  isGenerating?: boolean;
}

/**
 * Get analysis status display (PRD-08)
 */
function getAnalysisStatusDisplay(status: string, stage?: string, isZh?: boolean) {
  switch (status) {
    case "generating": {
      const stageText = stage ? ` (${stage})` : "";
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: isZh ? `分析中${stageText}` : `Analyzing${stageText}`,
        className: "text-info",
      };
    }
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
    default:
      return {
        icon: <Brain className="w-3 h-3" />,
        text: isZh ? "未知" : "Unknown",
        className: "text-base-content/50",
      };
  }
}

/**
 * Get image status display (PRD-08)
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
        icon: <ImageIcon className="w-3 h-3" />,
        text: isZh ? "未生成" : "Not generated",
        className: "text-base-content/50",
      };
  }
}

function PortraitManagerCard({
  portraits,
  isLoading,
  error,
  onPin,
  onRetry,
  quota,
  quotaLoading = false,
  pinnedPortrait,
  onDelete,
  onGenerateImage,
  onOpenDetail,
  canGenerate = false,
  isGenerating = false,
}: PortraitManagerCardProps) {
  const { i18n } = useTranslation();
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const icon = <Sparkles className="w-5 h-5" />;
  const isZh = i18n.language?.startsWith("zh");

  // Get filters from store
  const {
    statusFilter,
    assetFilter,
    pinnedFilter,
    timeRangeFilter,
    searchQuery,
    openDrawer,
  } = usePortraitManagerStore();

  // Filter portraits and find pinned item
  const { filteredPortraits, pinnedInFiltered } = useMemo(() => {
    const filtered = portraits.filter((p) =>
      matchesFilters(p, {
        statusFilter,
        assetFilter,
        pinnedFilter,
        timeRangeFilter,
        searchQuery,
      })
    );

    // Find pinned portrait in filtered results
    const pinned = filtered.find((p) => p.pinned) || null;

    // Keep pinned in list so users can perform operations on it
    return {
      filteredPortraits: filtered,
      pinnedInFiltered: pinned,
    };
  }, [portraits, statusFilter, assetFilter, pinnedFilter, timeRangeFilter, searchQuery]);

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

  // No early return for empty - show full structure with empty state in list area

  const handlePin = async (portraitId: string, currentPinned: boolean) => {
    setPinningId(portraitId);
    const success = await onPin(portraitId, !currentPinned);
    if (success) {
      toast.success(currentPinned ? (isZh ? "已取消置顶" : "Unpinned") : (isZh ? "已置顶" : "Pinned as featured"));
    } else {
      toast.error(isZh ? "操作失败" : "Failed to update");
    }
    setPinningId(null);
  };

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

  const handleGenerateImage = async (portraitId: string) => {
    if (!onGenerateImage) return;
    setGeneratingId(portraitId);
    const success = await onGenerateImage(portraitId);
    if (!success) {
      toast.error(isZh ? "生成失败" : "Failed to generate");
    }
    setGeneratingId(null);
  };

  const handleDownload = async (portrait: PortraitHistoryItem) => {
    if (!portrait.imageUrl) return;

    try {
      const response = await fetch(portrait.imageUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `portrait-${portrait.portraitId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      toast.error(isZh ? "下载失败" : "Download failed");
    }
  };

  const handleCopyUrl = async (imageUrl: string) => {
    try {
      await navigator.clipboard.writeText(imageUrl);
      toast.success(isZh ? "已复制 URL" : "Image URL copied");
    } catch {
      toast.error(isZh ? "复制失败" : "Failed to copy");
    }
  };

  const handleOpenDetail = (portraitId: string) => {
    openDrawer(portraitId);
    onOpenDetail?.(portraitId);
  };

  // Determine which tagline to display for pinned portrait
  const displayTagline = pinnedInFiltered
    ? (isZh && pinnedInFiltered.taglineZh
        ? pinnedInFiltered.taglineZh
        : pinnedInFiltered.tagline)
    : null;

  return (
    <ModuleCard title={isZh ? "AI 画像管理" : "AI Portraits"} icon={icon}>
      {/* Summary Row */}
      <PortraitSummaryRow
        quota={quota ?? null}
        quotaLoading={quotaLoading}
        portraits={portraits}
        pinnedPortrait={pinnedPortrait ?? null}
        onOpenPinned={() => pinnedPortrait && handleOpenDetail(pinnedPortrait.portraitId)}
      />

      {/* Featured Portrait - Pinned Item (if exists) */}
      {pinnedInFiltered && (
        <div className="mt-4 card bg-base-200 border-dashed-neutral overflow-hidden">
          <div className="card-body">
            <h3 className="card-title text-lg gap-2">
              <Sparkles className="w-5 h-5" />
              {isZh ? "精选画像" : "Featured Portrait"}
            </h3>

            <div className="flex flex-col md:flex-row gap-6 mt-4">
              {/* Portrait Image */}
              <div className="relative group">
                {pinnedInFiltered.imageUrl ? (
                  <div className="w-full md:w-64 aspect-square rounded-xl overflow-hidden shadow-lg">
                    <img
                      src={pinnedInFiltered.imageUrl}
                      alt={displayTagline || ""}
                      className="w-full h-full object-cover transition-transform group-hover:scale-105 cursor-pointer"
                      onClick={() => handleOpenDetail(pinnedInFiltered.portraitId)}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        target.style.display = "none";
                        target.parentElement?.classList.add(
                          "bg-base-300",
                          "flex",
                          "items-center",
                          "justify-center"
                        );
                      }}
                    />
                  </div>
                ) : (
                  <div className="w-full md:w-64 aspect-square rounded-xl bg-base-300 flex items-center justify-center">
                    <Image className="w-16 h-16 text-base-content/30" />
                  </div>
                )}

                {/* Image overlay actions */}
                {pinnedInFiltered.imageUrl && (
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 rounded-xl">
                    <button
                      onClick={() => handleDownload(pinnedInFiltered)}
                      className="btn btn-circle btn-sm btn-ghost text-white"
                      title={isZh ? "下载" : "Download"}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleCopyUrl(pinnedInFiltered.imageUrl!)}
                      className="btn btn-circle btn-sm btn-ghost text-white"
                      title={isZh ? "复制 URL" : "Copy URL"}
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <a
                      href={pinnedInFiltered.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-circle btn-sm btn-ghost text-white"
                      title={isZh ? "新窗口打开" : "Open in new tab"}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                )}
              </div>

              {/* Portrait Info */}
              <div className="flex-1 flex flex-col justify-center">
                <p
                  className="text-lg md:text-xl font-medium leading-relaxed cursor-pointer hover:text-primary transition-colors"
                  onClick={() => handleOpenDetail(pinnedInFiltered.portraitId)}
                >
                  "{displayTagline}"
                </p>
                <div className="mt-4 text-sm text-base-content/50">
                  {isZh ? "创建于" : "Created"}{" "}
                  {new Date(pinnedInFiltered.createdAt).toLocaleDateString(
                    isZh ? "zh-CN" : "en-US"
                  )}
                </div>

                {/* Action buttons for mobile */}
                <div className="flex gap-2 mt-4 md:hidden">
                  {pinnedInFiltered.imageUrl && (
                    <>
                      <button
                        onClick={() => handleDownload(pinnedInFiltered)}
                        className="btn btn-outline btn-sm flex-1"
                      >
                        <Download className="w-4 h-4" />
                        {isZh ? "下载" : "Download"}
                      </button>
                      <button
                        onClick={() => handleCopyUrl(pinnedInFiltered.imageUrl!)}
                        className="btn btn-outline btn-sm flex-1"
                      >
                        <Copy className="w-4 h-4" />
                        {isZh ? "复制" : "Copy"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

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
            <a
              href="/git-insights"
              className="btn btn-primary btn-sm"
            >
              {isZh ? "前往 Insights" : "Go to Insights"}
            </a>
          </div>
        ) : filteredPortraits.length === 0 ? (
          /* Has data but filters result in empty */
          <div className="text-center py-8 text-base-content/50">
            {isZh ? "没有符合筛选条件的记录" : "No portraits match your filters"}
          </div>
        ) : (
          filteredPortraits.map((portrait) => {
            const analysisDisplay = getAnalysisStatusDisplay(
              portrait.analysisStatus,
              portrait.analysisStage,
              isZh
            );
            const imageDisplay = getImageStatusDisplay(portrait.imageStatus, isZh);
            const isPinning = pinningId === portrait.portraitId;
            const isDeleting = deletingId === portrait.portraitId;
            const isGeneratingThis = generatingId === portrait.portraitId;
            const canPinThis = portrait.hasImage;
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
                      alt={isZh && portrait.taglineZh ? portrait.taglineZh : portrait.tagline}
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
                    {isZh && portrait.taglineZh ? portrait.taglineZh : portrait.tagline}
                  </p>

                  {/* Dual Progress Badges (PRD-08) */}
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {/* Analysis Status */}
                    <span className={`flex items-center gap-1 text-xs ${analysisDisplay.className}`}>
                      <Brain className="w-3 h-3" />
                      {analysisDisplay.text}
                    </span>

                    {/* Image Status */}
                    <span className={`flex items-center gap-1 text-xs ${imageDisplay.className}`}>
                      <ImageIcon className="w-3 h-3" />
                      {imageDisplay.text}
                    </span>

                    {/* Pinned Badge */}
                    {portrait.pinned && (
                      <span className="badge badge-xs badge-primary">
                        {isZh ? "置顶" : "Pinned"}
                      </span>
                    )}

                    {/* Date */}
                    <span className="text-xs text-base-content/50">
                      {new Date(portrait.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-1 justify-end">
                  {/* View Details */}
                  <button
                    onClick={() => handleOpenDetail(portrait.portraitId)}
                    className="btn btn-ghost btn-xs"
                    title={isZh ? "查看详情" : "Details"}
                  >
                    <Eye className="w-3 h-3" />
                  </button>

                  {/* Generate Image */}
                  {canGenerateThis && onGenerateImage && (
                    <button
                      onClick={() => handleGenerateImage(portrait.portraitId)}
                      disabled={isGeneratingThis || isGenerating}
                      className="btn btn-ghost btn-xs text-primary"
                      title={isZh ? "生成图片" : "Generate Image"}
                    >
                      {isGeneratingThis ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                    </button>
                  )}

                  {/* Regenerate Image */}
                  {portrait.hasImage && onGenerateImage && (
                    <button
                      onClick={() => handleGenerateImage(portrait.portraitId)}
                      disabled={isGeneratingThis || isGenerating || !canGenerate}
                      className="btn btn-ghost btn-xs"
                      title={isZh ? "重新生成" : "Regenerate"}
                    >
                      {isGeneratingThis ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                    </button>
                  )}

                  {/* Pin/Unpin */}
                  {canPinThis && (
                    <button
                      onClick={() => handlePin(portrait.portraitId, portrait.pinned)}
                      disabled={isPinning}
                      className={`btn btn-ghost btn-xs ${portrait.pinned ? "text-primary" : ""}`}
                      title={portrait.pinned ? (isZh ? "取消置顶" : "Unpin") : (isZh ? "置顶" : "Pin")}
                    >
                      {isPinning ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : portrait.pinned ? (
                        <PinOff className="w-3 h-3" />
                      ) : (
                        <Pin className="w-3 h-3" />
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

                  {/* Copy URL */}
                  {portrait.imageUrl && (
                    <button
                      onClick={() => handleCopyUrl(portrait.imageUrl!)}
                      className="btn btn-ghost btn-xs"
                      title={isZh ? "复制 URL" : "Copy URL"}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  )}

                  {/* Delete */}
                  {onDelete && (
                    <>
                      {confirmDeleteId === portrait.portraitId ? (
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleDelete(portrait.portraitId)}
                            disabled={isDeleting}
                            className="btn btn-error btn-xs"
                          >
                            {isDeleting ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              isZh ? "确认" : "Confirm"
                            )}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="btn btn-ghost btn-xs"
                          >
                            {isZh ? "取消" : "Cancel"}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(portrait.portraitId)}
                          className="btn btn-ghost btn-xs text-error"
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

