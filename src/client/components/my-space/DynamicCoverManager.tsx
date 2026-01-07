/**
 * DynamicCoverManager Component
 *
 * Manages dynamic cover functionality:
 * - Display cover status and preview
 * - Copy URL for README embedding
 * - Preview cover image
 * - Revoke dynamic cover
 * - Re-render cover
 * - View rendering task history
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Image as ImageIcon,
  Copy,
  Eye,
  X,
  RefreshCw,
  Check,
  AlertTriangle,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { ModuleCard, ModuleSkeleton, ModuleError } from "./ModuleCard";
import { useDynamicCover } from "../../hooks/use-dynamic-cover";
import { useAuth } from "../../hooks/use-auth";

/**
 * Get task status display
 */
function getTaskStatusDisplay(
  status: string,
  t: (key: string) => string
) {
  switch (status) {
    case "pending":
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: t("dynamicCover.task.pending"),
        className: "text-info",
      };
    case "rendering":
      return {
        icon: <Loader2 className="w-3 h-3 animate-spin" />,
        text: t("dynamicCover.task.rendering"),
        className: "text-info",
      };
    case "done":
      return {
        icon: <Check className="w-3 h-3" />,
        text: t("dynamicCover.task.done"),
        className: "text-success",
      };
    case "failed":
      return {
        icon: <AlertTriangle className="w-3 h-3" />,
        text: t("dynamicCover.task.failed"),
        className: "text-error",
      };
    default:
      return {
        icon: <Loader2 className="w-3 h-3" />,
        text: status,
        className: "text-base-content/50",
      };
  }
}

export function DynamicCoverManager() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const {
    status,
    isLoading,
    error,
    tasks,
    tasksLoading,
    tasksError,
    refetch,
    refetchTasks,
    revoke,
    rerender,
  } = useDynamicCover(isAuthenticated);

  const [isRevoking, setIsRevoking] = useState(false);
  const [isRerendering, setIsRerendering] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const icon = <ImageIcon className="w-5 h-5" />;

  // Loading state
  if (isLoading) {
    return <ModuleSkeleton title={t("dynamicCover.manage.title")} icon={icon} lines={4} />;
  }

  // Error state
  if (error) {
    return (
      <ModuleError
        title={t("dynamicCover.manage.title")}
        icon={icon}
        message={error}
        onRetry={refetch}
      />
    );
  }

  const isActive = status?.isActive ?? false;
  const coverImageUrl = status?.coverImageUrl;
  const coverUrl = status?.coverUrl;

  // Handle copy URL
  const handleCopyUrl = async () => {
    if (!coverUrl) return;

    const fullUrl = `${window.location.origin}${coverUrl}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      toast.success(t("dynamicCover.manage.urlCopied"));
    } catch {
      toast.error("Failed to copy URL");
    }
  };

  // Handle preview
  const handlePreview = () => {
    if (!coverImageUrl) return;
    setShowPreview(true);
  };

  // Handle revoke
  const handleRevoke = async () => {
    if (!confirmRevoke) {
      setConfirmRevoke(true);
      return;
    }

    setIsRevoking(true);
    const success = await revoke();
    if (success) {
      toast.success(t("dynamicCover.manage.revoked"));
      setConfirmRevoke(false);
    } else {
      toast.error(t("dynamicCover.manage.revokeFailed"));
    }
    setIsRevoking(false);
  };

  // Handle re-render
  const handleRerender = async () => {
    setIsRerendering(true);
    const result = await rerender();
    if (result.success) {
      toast.success(t("dynamicCover.manage.rerenderStarted"));
    } else {
      // Show specific error message if available
      const errorMessage = result.error || t("dynamicCover.manage.rerenderFailed");
      toast.error(errorMessage);
    }
    setIsRerendering(false);
  };

  // Check if there's an active rendering task
  const hasActiveTask = tasks.some(
    (task) => task.status === "pending" || task.status === "rendering"
  );

  return (
    <>
      <ModuleCard title={t("dynamicCover.manage.title")} icon={icon}>
        {/* Cover Preview Section */}
        <div className="space-y-4">
          {/* Preview Image */}
          <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-base-300">
            {isActive && coverImageUrl ? (
              <img
                src={coverImageUrl}
                alt="Dynamic Cover"
                className="w-full h-full object-contain"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-base-content/30">
                <ImageIcon className="w-12 h-12" />
              </div>
            )}
          </div>

          {/* Status */}
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Status:</span>
            <span
              className={`badge ${isActive ? "badge-success" : "badge-ghost"
                }`}
            >
              {isActive
                ? t("dynamicCover.manage.status.active")
                : t("dynamicCover.manage.status.notSet")}
            </span>
          </div>

          {/* Action Buttons */}
          {isActive && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleCopyUrl}
                className="btn btn-sm btn-primary"
                disabled={!coverUrl}
              >
                <Copy className="w-4 h-4" />
                {t("dynamicCover.manage.copyUrl")}
              </button>

              <button
                onClick={handlePreview}
                className="btn btn-sm btn-primary"
                disabled={!coverImageUrl}
              >
                <Eye className="w-4 h-4" />
                {t("dynamicCover.manage.preview")}
              </button>

              <button
                onClick={handleRerender}
                className="btn btn-sm btn-accent"
                disabled={hasActiveTask || isRerendering}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRerendering ? "animate-spin" : ""}`}
                />
                {t("dynamicCover.manage.rerender")}
              </button>

              {confirmRevoke ? (
                <div className="flex gap-2">
                  <button
                    onClick={handleRevoke}
                    className="btn btn-sm btn-error"
                    disabled={isRevoking}
                  >
                    {isRevoking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    {t("common.confirm")}
                  </button>
                  <button
                    onClick={() => setConfirmRevoke(false)}
                    className="btn btn-sm btn-ghost"
                  >
                    <X className="w-4 h-4" />
                    {t("common.cancel")}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmRevoke(true)}
                  className="btn btn-sm btn-error"
                >
                  <X className="w-4 h-4" />
                  {t("dynamicCover.manage.revoke")}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Task History Section */}
        <div className="divider my-4" />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">
              {t("dynamicCover.manage.title")} {t("pvAnalysis.trend")}
            </h3>
            <button
              onClick={refetchTasks}
              disabled={tasksLoading}
              className="btn btn-ghost btn-xs"
            >
              <RefreshCw
                className={`w-3 h-3 ${tasksLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>

          {tasksLoading && tasks.length === 0 ? (
            <div className="text-center py-4 text-base-content/50 text-sm">
              {t("common.loading")}
            </div>
          ) : tasksError ? (
            <div className="text-center py-4 text-error text-sm">
              {tasksError}
            </div>
          ) : tasks.length === 0 ? (
            <div className="text-center py-4 text-base-content/50 text-sm">
              {t("dynamicCover.manage.status.notSet")}
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {tasks.map((task) => {
                const statusDisplay = getTaskStatusDisplay(task.status, t);
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-base-300/50"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className={statusDisplay.className}>
                        {statusDisplay.icon}
                      </span>
                      <span
                        className={`text-xs ${statusDisplay.className} shrink-0`}
                      >
                        {statusDisplay.text}
                      </span>
                      <span className="text-xs text-base-content/50 shrink-0">
                        {new Date(task.createdAt).toLocaleDateString("en-US", {
                          month: "2-digit",
                          day: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {task.errorMessage && (
                        <span className="text-xs text-error truncate">
                          {task.errorMessage}
                        </span>
                      )}
                    </div>
                    {task.coverImageUrl && (
                      <a
                        href={task.coverImageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-xs"
                        title="View image"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ModuleCard>

      {/* Preview Modal */}
      {showPreview && coverImageUrl && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={() => setShowPreview(false)}
        >
          <div
            className="bg-base-100 rounded-lg p-4 max-w-4xl max-h-[90vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">
                {t("dynamicCover.manage.preview")}
              </h3>
              <button
                onClick={() => setShowPreview(false)}
                className="btn btn-ghost btn-sm"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={coverImageUrl}
              alt="Dynamic Cover Preview"
              className="w-full h-auto rounded-lg"
            />
          </div>
        </div>
      )}
    </>
  );
}

