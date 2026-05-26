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

import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  Image as ImageIcon,
  Copy,
  X,
  RefreshCw,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { ModuleSkeleton, ModuleError } from "./ModuleCard";
import { useDynamicCover } from "../../hooks/use-dynamic-cover";
import { useAuth } from "../../hooks/use-auth";
import { useSubscription } from "../../hooks/use-subscription";
import { ProFeatureLock } from "./ProFeatureLock";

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
        text: t("dynamicCover.task.pending"),
        statusClass: "status-info",
      };
    case "rendering":
      return {
        text: t("dynamicCover.task.rendering"),
        statusClass: "status-info",
      };
    case "done":
      return {
        text: t("dynamicCover.task.done"),
        statusClass: "status-success",
      };
    case "failed":
      return {
        text: t("dynamicCover.task.failed"),
        statusClass: "status-error",
      };
    default:
      return {
        text: status,
        statusClass: "status-neutral",
      };
  }
}

export function DynamicCoverManager() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { isPro } = useSubscription();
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
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [showRerenderModal, setShowRerenderModal] = useState(false);
  const rerenderModalRef = useRef<HTMLDialogElement>(null);
  const revokeModalRef = useRef<HTMLDialogElement>(null);

  // Control modal visibility
  useEffect(() => {
    if (showRerenderModal) {
      rerenderModalRef.current?.showModal();
    } else {
      rerenderModalRef.current?.close();
    }
  }, [showRerenderModal]);

  useEffect(() => {
    if (showRevokeModal) {
      revokeModalRef.current?.showModal();
    } else {
      revokeModalRef.current?.close();
    }
  }, [showRevokeModal]);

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

  // Handle revoke confirmation
  const handleConfirmRevoke = async () => {
    setIsRevoking(true);
    setShowRevokeModal(false);
    const success = await revoke();
    if (success) {
      toast.success(t("dynamicCover.manage.revoked"));
    } else {
      toast.error(t("dynamicCover.manage.revokeFailed"));
    }
    setIsRevoking(false);
  };

  // Handle re-render confirmation
  const handleConfirmRerender = async () => {
    setIsRerendering(true);
    setShowRerenderModal(false);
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
    <ProFeatureLock
      isPro={isPro}
      fullLock
      featureLabel={t(
        "dynamicCover.proOnly",
        "Dynamic Cover is a Pro feature. Upgrade to set a live README cover."
      )}
    >
    <>
      <div className="card bg-base-200 border-dashed-neutral">
        <div className="card-body">
          <h2 className="card-title text-lg gap-2">
            {icon}

            {t("dynamicCover.manage.title")}
          </h2>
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

            {/* Expiry (when active and shareLink has expiresAt) */}
            {isActive && status?.shareLink?.expiresAt && (
              <p className="text-xs text-base-content/70 text-center">
                {t("dynamicCover.manage.expiresAtLabel")}:{" "}
                {new Date(status.shareLink.expiresAt).toLocaleString()}
              </p>
            )}

            {/* URL Input with Actions - Centered */}
            {isActive && coverUrl && (
              <div className="flex justify-center items-center gap-2">
                <span
                  className={`cursor-pointer status ${isActive ? "status-success" : "status-neutral"}`}
                  title={t("dynamicCover.manage.status.active")}
                />
                <div className="join inline-flex">

                  <input
                    type="text"
                    readOnly
                    value={`${window.location.origin}${coverUrl}`}
                    className="input input-sm join-item bg-base-200 min-w-[300px]"
                  />
                  <button
                    onClick={handleCopyUrl}
                    className="btn btn-sm btn-accent join-item rounded-none"
                    title={t("dynamicCover.manage.copyUrl")}
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setShowRerenderModal(true)}
                    className="btn btn-sm btn-primary join-item rounded-none"
                    disabled={hasActiveTask || isRerendering}
                    title={t("dynamicCover.manage.rerender")}
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${isRerendering ? "animate-spin" : ""}`}
                    />
                  </button>
                  <button
                    onClick={() => setShowRevokeModal(true)}
                    className="btn btn-sm btn-error join-item rounded-r-lg"
                    disabled={isRevoking}
                    title={t("dynamicCover.manage.revoke")}
                  >
                    {isRevoking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <X className="w-4 h-4" />
                    )}
                  </button>
                </div>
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
                      className="flex items-center justify-between p-2"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className={`status ${statusDisplay.statusClass}`} />
                        <span className="text-xs shrink-0">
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
        </div>
      </div>

      {/* Rerender Confirmation Modal */}
      <dialog ref={rerenderModalRef} className="modal">
        <div className="modal-box">
          <h3 className="font-bold text-lg mb-4">
            {t("dynamicCover.manage.rerender")}
          </h3>
          <p className="py-4">
            {t("dynamicCover.manage.rerenderConfirm", {
              defaultValue: "Are you sure you want to re-render the dynamic cover? This action will start a new rendering task.",
            })}
          </p>
          <div className="modal-action">
            <form method="dialog">
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowRerenderModal(false)}
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmRerender}
                  disabled={isRerendering}
                >
                  {isRerendering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t("common.processing")}
                    </>
                  ) : (
                    t("common.confirm")
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button onClick={() => setShowRerenderModal(false)}>close</button>
        </form>
      </dialog>

      {/* Revoke Confirmation Modal */}
      <dialog ref={revokeModalRef} className="modal">
        <div className="modal-box">
          <h3 className="font-bold text-lg mb-4 text-error">
            {t("dynamicCover.manage.revoke")}
          </h3>
          <p className="py-4">
            {t("dynamicCover.manage.revokeConfirm", {
              defaultValue: "Are you sure you want to revoke the dynamic cover? This action cannot be undone.",
            })}
          </p>
          <div className="modal-action">
            <form method="dialog">
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowRevokeModal(false)}
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-error"
                  onClick={handleConfirmRevoke}
                  disabled={isRevoking}
                >
                  {isRevoking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t("common.processing")}
                    </>
                  ) : (
                    t("common.confirm")
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button onClick={() => setShowRevokeModal(false)}>close</button>
        </form>
      </dialog>
    </>
    </ProFeatureLock>
  );
}

