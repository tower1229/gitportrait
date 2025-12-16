/**
 * ManageSection Component
 *
 * PRD-07: Management area with Share Links and AI Portrait History.
 * - Share Links table (template type, PV, expiration, copy, revoke)
 * - AI Portrait History list (thumbnail, tagline, status, actions)
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Link2,
  Image,
  Copy,
  Trash2,
  Eye,
  Download,
  Pin,
  PinOff,
  Clock,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Calendar,
  Palette,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError, ModuleEmpty } from "./ModuleCard";
import { getDaysLeft, isExpiringSoon, type ShareLinkItem } from "../../hooks/use-share-links";
import type { PortraitHistoryItem, PortraitStatus } from "../../hooks/use-portrait";

interface ManageSectionProps {
  // Share Links
  links: ShareLinkItem[];
  linksLoading: boolean;
  linksError: Error | null;
  onRevokeLink: (token: string) => Promise<boolean>;
  isRevoking: boolean;
  onRefreshLinks: () => void;

  // Portrait History
  portraits: PortraitHistoryItem[];
  portraitsLoading: boolean;
  portraitsError: string | null;
  onPinPortrait: (portraitId: string, pinned: boolean) => Promise<boolean>;
  onRefreshPortraits: () => void;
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

      {/* Portrait History */}
      <PortraitHistoryCard
        portraits={portraits}
        isLoading={portraitsLoading}
        error={portraitsError}
        onPin={onPinPortrait}
        onRetry={onRefreshPortraits}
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
    if (timestamp == null || typeof timestamp !== "number") {
      return "-";
    }
    // Check if timestamp is valid (must be positive and reasonable)
    if (timestamp <= 0 || timestamp > Date.now() + 365 * 24 * 60 * 60 * 1000) {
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
                      className={`text-sm flex items-center gap-1 ${
                        expiringSoon ? "text-warning font-medium" : "text-base-content/70"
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
// Portrait History Card
// =================================================================

interface PortraitHistoryCardProps {
  portraits: PortraitHistoryItem[];
  isLoading: boolean;
  error: string | null;
  onPin: (portraitId: string, pinned: boolean) => Promise<boolean>;
  onRetry: () => void;
}

/**
 * Get status display
 */
function getStatusDisplay(status: PortraitStatus) {
  switch (status) {
    case "done":
      return { text: "Ready", className: "badge-success" };
    case "generating_prompt":
      return { text: "Preparing...", className: "badge-info" };
    case "generating_image":
      return { text: "Generating...", className: "badge-info" };
    case "uploading":
      return { text: "Uploading...", className: "badge-info" };
    case "ready_prompt":
      return { text: "Pending", className: "badge-warning" };
    case "failed":
      return { text: "Failed", className: "badge-error" };
    default:
      return { text: status, className: "badge-ghost" };
  }
}

function PortraitHistoryCard({
  portraits,
  isLoading,
  error,
  onPin,
  onRetry,
}: PortraitHistoryCardProps) {
  const { i18n } = useTranslation();
  const [pinningId, setPinningId] = useState<string | null>(null);
  const icon = <Image className="w-5 h-5" />;
  const isZh = i18n.language?.startsWith("zh");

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

  if (portraits.length === 0) {
    return (
      <ModuleEmpty
        title="AI Portraits"
        icon={icon}
        message="No AI portraits yet. Generate one from Insights!"
        action={{ label: "Go to Insights", href: "/git-insights" }}
      />
    );
  }

  const handlePin = async (portraitId: string, currentPinned: boolean) => {
    setPinningId(portraitId);
    const success = await onPin(portraitId, !currentPinned);
    if (success) {
      toast.success(currentPinned ? "Unpinned" : "Pinned as featured");
    } else {
      toast.error("Failed to update");
    }
    setPinningId(null);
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
      toast.error("Download failed");
    }
  };

  const handleCopyUrl = async (imageUrl: string) => {
    try {
      await navigator.clipboard.writeText(imageUrl);
      toast.success("Image URL copied");
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <ModuleCard title="AI Portraits" icon={icon}>
      <div className="space-y-3 mt-2 max-h-80 overflow-y-auto">
        {portraits.map((portrait) => {
          const statusDisplay = getStatusDisplay(portrait.status);
          const isDone = portrait.status === "done";
          const isPinning = pinningId === portrait.portraitId;

          return (
            <div
              key={portrait.portraitId}
              className="flex items-start gap-3 p-2 rounded-lg bg-base-300/50 hover:bg-base-300 transition-colors"
            >
              {/* Thumbnail */}
              <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 bg-base-300">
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
                <p className="text-sm line-clamp-2">
                  {isZh && portrait.taglineZh ? portrait.taglineZh : portrait.tagline}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <span className={`badge badge-xs ${statusDisplay.className}`}>
                    {statusDisplay.text}
                  </span>
                  {portrait.pinned && (
                    <span className="badge badge-xs badge-primary">{isZh ? "已置顶" : "Pinned"}</span>
                  )}
                  <span className="text-xs text-base-content/50">
                    {new Date(portrait.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-1">
                {/* Pin/Unpin */}
                {isDone && (
                  <button
                    onClick={() => handlePin(portrait.portraitId, portrait.pinned)}
                    disabled={isPinning}
                    className={`btn btn-ghost btn-xs ${portrait.pinned ? "text-primary" : ""}`}
                    title={portrait.pinned ? "Unpin" : "Pin"}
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
                    title="Download"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                )}

                {/* Copy URL */}
                {portrait.imageUrl && (
                  <button
                    onClick={() => handleCopyUrl(portrait.imageUrl!)}
                    className="btn btn-ghost btn-xs"
                    title="Copy URL"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ModuleCard>
  );
}

