/**
 * TodaySection Component
 *
 * PRD-07: Main action area with Data Refresh and Share CTA buttons.
 * - Free users: Show refresh policy (auto-update every 10 days)
 * - Pro users: Show Refresh button with cooldown state
 * - Copy latest share link button
 * - Download portrait button
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  RefreshCw,
  Copy,
  Download,
  Clock,
  CheckCircle,
  AlertCircle,
  Zap,
} from "lucide-react";
import { apiPost } from "@/lib/api-client";
import type { UserSettings } from "../../hooks/use-settings";
import type { ShareLinkItem } from "../../hooks/use-share-links";
import type { PortraitHistoryItem } from "../../hooks/use-portrait";

interface TodaySectionProps {
  settings: UserSettings | null;
  settingsLoading: boolean;
  settingsError: Error | null;
  latestLink: ShareLinkItem | null;
  pinnedPortrait: PortraitHistoryItem | null;
  onRefreshSettings: () => void;
}

/**
 * Format relative time from timestamp
 */
function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return "Never";

  const now = Date.now();
  const diffMs = now - timestamp;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMinutes = Math.floor(diffMs / (1000 * 60));

  if (diffDays > 0) {
    return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  }
  if (diffHours > 0) {
    return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  }
  if (diffMinutes > 0) {
    return `${diffMinutes} minute${diffMinutes > 1 ? "s" : ""} ago`;
  }
  return "Just now";
}

/**
 * Format next refresh time
 */
function formatNextRefresh(timestamp: number | null): string {
  if (!timestamp) return "";

  const now = Date.now();
  const diffMs = timestamp - now;
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));

  if (diffHours <= 0) return "";
  if (diffHours < 24) {
    return `Next refresh in ${diffHours}h`;
  }

  const diffDays = Math.ceil(diffHours / 24);
  return `Next refresh in ${diffDays}d`;
}

/**
 * Get status icon and color
 */
function getStatusDisplay(status: string | null) {
  switch (status) {
    case "updating":
      return {
        icon: <RefreshCw className="w-4 h-4 animate-spin" />,
        color: "text-info",
        text: "Updating...",
      };
    case "ready":
      return {
        icon: <CheckCircle className="w-4 h-4" />,
        color: "text-success",
        text: "Ready",
      };
    case "failed":
      return {
        icon: <AlertCircle className="w-4 h-4" />,
        color: "text-error",
        text: "Failed",
      };
    default:
      // For null/undefined status, show as Ready (most common state)
      return {
        icon: <CheckCircle className="w-4 h-4" />,
        color: "text-success",
        text: "Ready",
      };
  }
}

export function TodaySection({
  settings,
  settingsLoading,
  settingsError,
  latestLink,
  pinnedPortrait,
  onRefreshSettings,
}: TodaySectionProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isPro = settings?.plan === "pro" || settings?.plan === "premium";
  const canRefresh = settings?.canRefresh ?? false;
  const statusDisplay = getStatusDisplay(settings?.updateStatus ?? null);

  /**
   * Handle data refresh (Pro only)
   */
  const handleRefresh = async () => {
    if (!isPro || !canRefresh) return;

    try {
      setIsRefreshing(true);
      await apiPost("/api/github/data");
      toast.success("Data refreshed");
      onRefreshSettings();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Refresh failed";
      toast.error(message);
    } finally {
      setIsRefreshing(false);
    }
  };

  /**
   * Copy share link to clipboard
   */
  const handleCopyLink = async () => {
    if (!latestLink?.shareLink) {
      toast.error("No link available");
      return;
    }

    try {
      await navigator.clipboard.writeText(latestLink.shareLink);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Failed to copy");
    }
  };

  /**
   * Download portrait image
   */
  const handleDownloadPortrait = async () => {
    if (!pinnedPortrait?.imageUrl) {
      toast.error("No portrait available");
      return;
    }

    try {
      // Fetch image and trigger download
      const response = await fetch(pinnedPortrait.imageUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `portrait-${pinnedPortrait.portraitId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Download failed");
    }
  };

  // Loading state
  if (settingsLoading) {
    return (
      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title text-lg gap-2">
            <Zap className="w-5 h-5" />
            Today
          </h2>
          <div className="flex flex-wrap gap-4 mt-4 animate-pulse">
            <div className="h-10 w-32 bg-base-300 rounded" />
            <div className="h-10 w-32 bg-base-300 rounded" />
            <div className="h-10 w-32 bg-base-300 rounded" />
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (settingsError) {
    return (
      <div className="card bg-base-200 border border-error/30">
        <div className="card-body">
          <h2 className="card-title text-lg gap-2">
            <Zap className="w-5 h-5" />
            Today
          </h2>
          <div className="flex items-center gap-3 text-error">
            <AlertCircle className="w-5 h-5" />
            <span>Failed to load settings</span>
            <button onClick={onRefreshSettings} className="btn btn-ghost btn-sm ml-auto">
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card bg-base-200 border border-base-300">
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          <Zap className="w-5 h-5" />
          Today
        </h2>

        {/* Data Refresh Section */}
        <div className="mt-4">
          <div className="flex items-center gap-2 text-sm text-base-content/70 mb-3">
            <span className={statusDisplay.color}>{statusDisplay.icon}</span>
            <span>{statusDisplay.text}</span>
            <span className="text-base-content/50">•</span>
            <span>Last updated: {formatRelativeTime(settings?.lastUpdated ?? null)}</span>
          </div>

          {/* Free user policy text */}
          {!isPro && (
            <div className="text-sm text-base-content/60 mb-3">
              <Clock className="w-4 h-4 inline mr-1" />
              Auto-updated every 10 days
            </div>
          )}

          {/* Pro user refresh button */}
          {isPro && (
            <div className="mb-3">
              {canRefresh ? (
                <button
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  className="btn btn-primary btn-sm"
                >
                  {isRefreshing ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  {isRefreshing ? "Refreshing..." : "Refresh now"}
                </button>
              ) : (
                <button disabled className="btn btn-ghost btn-sm opacity-60">
                  <Clock className="w-4 h-4" />
                  {formatNextRefresh(settings?.nextRefreshAt ?? null)}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quick Action Buttons */}
        <div className="divider my-2" />
        <div className="flex flex-wrap gap-3">
          {/* Copy Share Link */}
          <button
            onClick={handleCopyLink}
            disabled={!latestLink?.shareLink}
            className="btn btn-outline btn-sm"
          >
            <Copy className="w-4 h-4" />
            {latestLink?.shareLink ? "Copy share link" : "No link available"}
          </button>

          {/* Download Portrait */}
          <button
            onClick={handleDownloadPortrait}
            disabled={!pinnedPortrait?.imageUrl}
            className="btn btn-outline btn-sm"
          >
            <Download className="w-4 h-4" />
            Download portrait
          </button>

          {/* Quick link to create card */}
          {!latestLink && (
            <Link to="/git-card" className="btn btn-primary btn-sm">
              Create your first card
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

