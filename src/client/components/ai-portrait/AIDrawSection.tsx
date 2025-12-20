/**
 * AIDrawSection Component
 *
 * 独立的 AI 生图功能组件
 * AI生图功能独立化改造：从 PortraitSection 中分离出来
 */

import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import type { PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";

/**
 * Component Props
 */
interface AIDrawSectionProps {
  /** AI Brief 是否就绪（基于 aiPortrait.result 是否存在） */
  isBriefReady: boolean;
  /** 是否为 Pro 用户 */
  isPro?: boolean;
  /** 配额信息 */
  quota: QuotaInfo | null;
  /** 是否正在生成图片 */
  isGenerating: boolean;
  /** 当前图片生成状态 */
  currentStatus: PortraitStatus | null;
  /** 当前图片 URL */
  currentImageUrl: string | null;
  /** 生成错误信息 */
  generationError: string | null;
  /** 生成图片回调 */
  onGenerate?: () => Promise<void>;
  /** 重新生成图片回调 */
  onRegenerate?: () => Promise<void>;
  /** 当前 Portrait ID */
  currentPortraitId?: string | null;
}

/**
 * AIDrawSection - 主组件
 */
export function AIDrawSection({
  isBriefReady,
  isPro,
  quota,
  isGenerating,
  currentStatus,
  currentImageUrl,
  generationError,
  onGenerate,
  onRegenerate,
  currentPortraitId,
}: AIDrawSectionProps) {
  const { t } = useTranslation();
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Determine current state
  const hasImage = !!currentImageUrl;
  // 如果有图片，或者状态是 done 且有图片，都认为是完成状态
  const isDone = hasImage || (currentStatus === "done" && currentImageUrl);
  const isFailed = currentStatus === "failed" && !hasImage;
  const isInProgress =
    isGenerating ||
    currentStatus === "generating_prompt" ||
    currentStatus === "generating_image" ||
    currentStatus === "uploading";

  // Handle generate
  const handleGenerate = useCallback(async () => {
    if (!onGenerate) return;
    setIsActionLoading(true);
    try {
      await onGenerate();
    } finally {
      setIsActionLoading(false);
    }
  }, [onGenerate]);

  // Handle regenerate
  const handleRegenerate = useCallback(async () => {
    if (!onRegenerate) return;
    setIsActionLoading(true);
    try {
      await onRegenerate();
    } finally {
      setIsActionLoading(false);
    }
  }, [onRegenerate]);

  // Handle copy
  const handleCopy = useCallback(async () => {
    if (!currentImageUrl) return;
    try {
      await navigator.clipboard.writeText(currentImageUrl);
      toast.success(t("aidraw.copied", "Copied to clipboard"));
    } catch {
      toast.error(t("aidraw.copyFailed", "Failed to copy"));
    }
  }, [currentImageUrl, t]);

  // Handle download
  const handleDownload = useCallback(() => {
    if (!currentImageUrl) return;
    const link = document.createElement("a");
    link.href = currentImageUrl;
    link.download = `gitportrait-${currentPortraitId || Date.now()}.png`;
    link.click();
  }, [currentImageUrl, currentPortraitId]);

  const canGenerate = quota?.canGenerate ?? false;

  return (
    <div className="card bg-base-100 shadow-sm">
      <div className="card-body">
        <h3 className="card-title text-lg flex items-center justify-center gap-2">
          <ImageIcon />
          {t("aidraw.title", "AI Portrait Draw")}
        </h3>

        {/* Not ready state */}
        {!isBriefReady && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <div className="text-base-content/30">
              <ImageIcon />
            </div>
            <p className="text-sm text-base-content/50">
              {t(
                "aidraw.notReady",
                "Complete AI Brief first to generate images"
              )}
            </p>
          </div>
        )}

        {/* Generating state */}
        {isBriefReady && isInProgress && (
          <GeneratingState currentStatus={currentStatus} />
        )}

        {/* Failed state */}
        {isBriefReady && isFailed && (
          <FailedState
            generationError={generationError}
            onRetry={handleGenerate}
            isActionLoading={isActionLoading}
          />
        )}

        {/* Done state - 显示已生成的图片 */}
        {isBriefReady && hasImage && currentImageUrl && (
          <DoneState
            currentImageUrl={currentImageUrl}
            currentPortraitId={currentPortraitId}
            canGenerate={canGenerate}
            isActionLoading={isActionLoading}
            quota={quota}
            isPro={isPro}
            onCopy={handleCopy}
            onDownload={handleDownload}
            onRegenerate={handleRegenerate}
          />
        )}

        {/* Ready state (default) - 没有图片时显示生成按钮 */}
        {isBriefReady && !isInProgress && !isFailed && !hasImage && (
          <ReadyState
            canGenerate={canGenerate}
            isActionLoading={isActionLoading}
            quota={quota}
            isPro={isPro}
            onGenerate={handleGenerate}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Generating State Component
 */
function GeneratingState({
  currentStatus,
}: {
  currentStatus: PortraitStatus | null;
}) {
  const { t } = useTranslation();

  const statusText: Record<string, string> = {
    generating_prompt: t("aidraw.status.generatingPrompt", "Generating prompt..."),
    generating_image: t("aidraw.status.generating", "Generating image..."),
    uploading: t("aidraw.status.uploading", "Uploading..."),
  };

  const getProgressValue = () => {
    if (currentStatus === "uploading") return 80;
    if (currentStatus === "generating_image") return 60;
    if (currentStatus === "generating_prompt") return 20;
    return 40;
  };

  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <div className="relative">
        <span className="loading loading-spinner loading-lg text-primary"></span>
      </div>
      <div className="text-center">
        <p className="font-medium text-base-content">
          {statusText[currentStatus as string] ||
            t("aidraw.status.processing", "Processing...")}
        </p>
        <p className="text-sm text-base-content/60 mt-1">
          {t("aidraw.pleaseWait", "This may take up to 30 seconds")}
        </p>
      </div>
      <div className="w-full max-w-xs">
        <progress
          className="progress progress-primary w-full"
          value={getProgressValue()}
          max="100"
        ></progress>
      </div>
    </div>
  );
}

/**
 * Failed State Component
 */
function FailedState({
  generationError,
  onRetry,
  isActionLoading,
}: {
  generationError: string | null;
  onRetry: () => void;
  isActionLoading: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <div className="text-error">
        <ErrorIcon />
      </div>
      <div className="text-center">
        <p className="font-semibold text-error">
          {t("aidraw.failed.title", "Generation Failed")}
        </p>
        <p className="text-sm text-base-content/60 mt-1 max-w-xs">
          {generationError ||
            t("aidraw.failed.description", "Something went wrong. Please try again.")}
        </p>
      </div>
      <button
        className="btn btn-outline btn-error btn-sm"
        onClick={onRetry}
        disabled={isActionLoading}
      >
        {isActionLoading ? (
          <>
            <span className="loading loading-spinner loading-xs"></span>
            {t("aidraw.retrying", "Retrying...")}
          </>
        ) : (
          <>
            <RefreshIcon />
            {t("aidraw.retry", "Retry")}
          </>
        )}
      </button>
    </div>
  );
}

/**
 * Done State Component
 */
function DoneState({
  currentImageUrl,
  currentPortraitId,
  canGenerate,
  isActionLoading,
  quota,
  isPro,
  onCopy,
  onDownload,
  onRegenerate,
}: {
  currentImageUrl: string;
  currentPortraitId?: string | null;
  canGenerate: boolean;
  isActionLoading: boolean;
  quota: QuotaInfo | null;
  isPro?: boolean;
  onCopy: () => void;
  onDownload: () => void;
  onRegenerate: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Generated Image */}
      <div className="relative w-full max-w-sm aspect-square rounded-lg overflow-hidden shadow-lg">
        <img
          src={currentImageUrl}
          alt="AI Generated Portrait"
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap justify-center gap-2">
        <button
          className="btn btn-sm btn-ghost"
          onClick={onCopy}
          title={t("aidraw.copy", "Copy")}
        >
          <CopyIcon />
          {t("aidraw.copy", "Copy")}
        </button>

        <button
          className="btn btn-sm btn-ghost"
          onClick={onDownload}
          title={t("aidraw.download", "Download")}
        >
          <DownloadIcon />
          {t("aidraw.download", "Download")}
        </button>

        <button
          className="btn btn-sm btn-outline btn-primary"
          onClick={onRegenerate}
          disabled={!canGenerate || isActionLoading}
        >
          {isActionLoading ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("aidraw.regenerating", "Regenerating...")}
            </>
          ) : (
            <>
              <RefreshIcon />
              {t("aidraw.regenerate", "Regenerate")}
            </>
          )}
        </button>
      </div>

      <QuotaDisplay quota={quota} isPro={isPro} />
    </div>
  );
}

/**
 * Ready State Component
 */
function ReadyState({
  canGenerate,
  isActionLoading,
  quota,
  isPro,
  onGenerate,
}: {
  canGenerate: boolean;
  isActionLoading: boolean;
  quota: QuotaInfo | null;
  isPro?: boolean;
  onGenerate: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <button
        className="btn btn-primary btn-wide"
        onClick={onGenerate}
        disabled={!canGenerate || isActionLoading}
      >
        {isActionLoading ? (
          <>
            <span className="loading loading-spinner loading-sm"></span>
            {t("aidraw.generating", "Generating...")}
          </>
        ) : canGenerate ? (
          <>
            <ImageIcon />
            {t("aidraw.generateImage", "Generate Image")}
          </>
        ) : (
          <>
            <LockIcon />
            {t("aidraw.quotaExceeded", "Quota Exceeded")}
          </>
        )}
      </button>
      <QuotaDisplay quota={quota} isPro={isPro} />
    </div>
  );
}

/**
 * Quota Display Component
 */
function QuotaDisplay({
  quota,
  isPro,
}: {
  quota: QuotaInfo | null;
  isPro?: boolean;
}) {
  const { t } = useTranslation();

  if (!quota) {
    return null;
  }

  return (
    <div className="text-xs text-base-content/60 text-center">
      {quota.displayText}
      {quota.showUpgrade && !isPro && (
        <a href="/subscription" className="ml-1 link link-primary font-medium">
          {t("aidraw.upgrade", "Upgrade")}
        </a>
      )}
    </div>
  );
}

// =================================================================
// Icons
// =================================================================

function ImageIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-10 w-10"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
      />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
      />
    </svg>
  );
}

export default AIDrawSection;

