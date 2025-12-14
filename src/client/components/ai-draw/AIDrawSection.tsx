/**
 * AIDrawSection Component (PRD-06)
 *
 * AI Portrait Draw UI component with multiple states:
 * - Ready: "Generate Image" button with quota display
 * - Generating: Progress animation with status
 * - Done: Image display with Pin/Copy/Download/Regenerate buttons
 * - Failed: Error message with Retry button
 */

import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import type { PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";

// =================================================================
// Types
// =================================================================

interface AIDrawSectionProps {
  /** Whether AI Brief is ready (required to generate) */
  isBriefReady: boolean;
  /** Whether user has Pro subscription */
  isPro: boolean;
  /** Current quota info */
  quota: QuotaInfo | null;
  /** Whether currently generating */
  isGenerating: boolean;
  /** Current generation status */
  currentStatus: PortraitStatus | null;
  /** Generated image URL */
  currentImageUrl: string | null;
  /** Generation error message */
  generationError: string | null;
  /** Callback to generate image */
  onGenerate: () => Promise<void>;
  /** Callback to regenerate image */
  onRegenerate: () => Promise<void>;
  /** Callback to pin portrait */
  onPin?: (pinned: boolean) => Promise<void>;
  /** Current portrait ID (for pin) */
  currentPortraitId?: string | null;
  /** Whether currently loading quota */
  quotaLoading?: boolean;
}

// =================================================================
// Sub-components
// =================================================================

/**
 * Quota Display
 */
function QuotaDisplay({
  quota,
  isPro,
}: {
  quota: QuotaInfo | null;
  isPro: boolean;
}) {
  const { t } = useTranslation();

  if (!quota) {
    return null;
  }

  return (
    <div className="text-xs text-base-content/60 text-center mt-2">
      {quota.displayText}
      {quota.showUpgrade && !isPro && (
        <a
          href="/subscription"
          className="ml-1 link link-primary font-medium"
        >
          {t("aidraw.upgrade", "Upgrade")}
        </a>
      )}
    </div>
  );
}

/**
 * Ready State - Show generate button
 */
function ReadyState({
  quota,
  isPro,
  onGenerate,
  isLoading,
}: {
  quota: QuotaInfo | null;
  isPro: boolean;
  onGenerate: () => void;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const canGenerate = quota?.canGenerate ?? false;

  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <button
        className="btn btn-primary btn-wide"
        onClick={onGenerate}
        disabled={!canGenerate || isLoading}
      >
        {isLoading ? (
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
 * Generating State - Show progress
 */
function GeneratingState({ status }: { status: PortraitStatus | null }) {
  const { t } = useTranslation();

  const statusText = {
    generating_image: t("aidraw.status.generating", "Generating image..."),
    uploading: t("aidraw.status.uploading", "Uploading..."),
  };

  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <div className="relative">
        <span className="loading loading-spinner loading-lg text-primary"></span>
      </div>
      <div className="text-center">
        <p className="font-medium text-base-content">
          {statusText[status as keyof typeof statusText] || t("aidraw.status.processing", "Processing...")}
        </p>
        <p className="text-sm text-base-content/60 mt-1">
          {t("aidraw.pleaseWait", "This may take up to 30 seconds")}
        </p>
      </div>
      {/* Progress indicator */}
      <div className="w-full max-w-xs">
        <progress
          className="progress progress-primary w-full"
          value={status === "uploading" ? 80 : 40}
          max="100"
        ></progress>
      </div>
    </div>
  );
}

/**
 * Done State - Show image with actions
 */
function DoneState({
  imageUrl,
  quota,
  isPro,
  onRegenerate,
  onPin,
  onCopy,
  onDownload,
  isRegenerating,
}: {
  imageUrl: string;
  quota: QuotaInfo | null;
  isPro: boolean;
  onRegenerate: () => void;
  onPin?: () => void;
  onCopy: () => void;
  onDownload: () => void;
  isRegenerating: boolean;
}) {
  const { t } = useTranslation();
  const canRegenerate = quota?.canGenerate ?? false;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Generated Image */}
      <div className="relative w-full max-w-sm aspect-square rounded-lg overflow-hidden shadow-lg">
        <img
          src={imageUrl}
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

        {onPin && (
          <button
            className="btn btn-sm btn-ghost"
            onClick={onPin}
            title={t("aidraw.pin", "Pin")}
          >
            <PinIcon />
            {t("aidraw.pin", "Pin")}
          </button>
        )}

        <button
          className="btn btn-sm btn-outline btn-primary"
          onClick={onRegenerate}
          disabled={!canRegenerate || isRegenerating}
        >
          {isRegenerating ? (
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
 * Failed State - Show error with retry
 */
function FailedState({
  error,
  onRetry,
  isRetrying,
}: {
  error: string | null;
  onRetry: () => void;
  isRetrying: boolean;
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
          {error || t("aidraw.failed.description", "Something went wrong. Please try again.")}
        </p>
      </div>
      <button
        className="btn btn-outline btn-error btn-sm"
        onClick={onRetry}
        disabled={isRetrying}
      >
        {isRetrying ? (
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
 * Not Ready State - Brief not ready yet
 */
function NotReadyState() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center">
      <div className="text-base-content/30">
        <ImageIcon />
      </div>
      <p className="text-sm text-base-content/50">
        {t("aidraw.notReady", "Complete AI Brief first to generate images")}
      </p>
    </div>
  );
}

// =================================================================
// Main Component
// =================================================================

/**
 * AIDrawSection - Main AI Portrait Draw Component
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
  onPin,
  currentPortraitId,
  quotaLoading,
}: AIDrawSectionProps) {
  const { t } = useTranslation();
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Determine current state
  const isDone = currentStatus === "done" && currentImageUrl;
  const isFailed = currentStatus === "failed";
  const isInProgress = isGenerating || currentStatus === "generating_image" || currentStatus === "uploading";

  // Handle generate
  const handleGenerate = useCallback(async () => {
    setIsActionLoading(true);
    try {
      await onGenerate();
    } finally {
      setIsActionLoading(false);
    }
  }, [onGenerate]);

  // Handle regenerate
  const handleRegenerate = useCallback(async () => {
    setIsActionLoading(true);
    try {
      await onRegenerate();
    } finally {
      setIsActionLoading(false);
    }
  }, [onRegenerate]);

  // Handle pin
  const handlePin = useCallback(async () => {
    if (!onPin) return;
    try {
      await onPin(true);
      toast.success(t("aidraw.pinned", "Pinned as featured"));
    } catch {
      toast.error(t("aidraw.pinFailed", "Failed to pin"));
    }
  }, [onPin, t]);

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

  return (
    <div className="card bg-base-100 shadow-sm">
      <div className="card-body">
        <h3 className="card-title text-lg flex items-center gap-2">
          <SparklesIcon />
          {t("aidraw.title", "AI Portrait")}
        </h3>

        {/* State-based rendering */}
        {!isBriefReady && <NotReadyState />}

        {isBriefReady && !isInProgress && !isDone && !isFailed && (
          <ReadyState
            quota={quota}
            isPro={isPro}
            onGenerate={handleGenerate}
            isLoading={isActionLoading || quotaLoading || false}
          />
        )}

        {isInProgress && <GeneratingState status={currentStatus} />}

        {isDone && currentImageUrl && (
          <DoneState
            imageUrl={currentImageUrl}
            quota={quota}
            isPro={isPro}
            onRegenerate={handleRegenerate}
            onPin={onPin ? handlePin : undefined}
            onCopy={handleCopy}
            onDownload={handleDownload}
            isRegenerating={isActionLoading}
          />
        )}

        {isFailed && (
          <FailedState
            error={generationError}
            onRetry={handleGenerate}
            isRetrying={isActionLoading}
          />
        )}
      </div>
    </div>
  );
}

// =================================================================
// Icons
// =================================================================

function SparklesIcon() {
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
        d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
      />
    </svg>
  );
}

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

function PinIcon() {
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
        d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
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

export default AIDrawSection;
