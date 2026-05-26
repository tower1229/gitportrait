/**
 * AIDrawSection Component
 *
 * 独立的 AI 生图功能组件
 * AI生图功能独立化改造：从 PortraitSection 中分离出来
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import type { PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";
import { formatProAiQuotaRemaining } from "@/lib/format-ai-quota";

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
  /** 重试图片生成回调（用于超时重试，支持状态恢复） */
  onRetry?: (portraitId: string) => Promise<void>;
  /** 当前 Portrait ID */
  currentPortraitId?: string | null;
  /** 是否有可用的 AI analysis 结果 */
  hasAnalysisResult?: boolean;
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
  onRetry,
  currentPortraitId,
  hasAnalysisResult = false,
}: AIDrawSectionProps) {
  const { t } = useTranslation();
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Determine current state
  const hasImage = !!currentImageUrl;
  const isFailed = currentStatus === "failed" && !hasImage;

  // 判断是否正在生成中
  // 如果 isGenerating 为 true 或状态是生成中，说明正在生成（包括重新生成）
  // ready_prompt 表示 prompt 已生成，等待触发图片生成（stage 2）
  // ready_image 表示图片已生成，等待触发上传（stage 3）
  const isInProgress =
    isGenerating ||
    currentStatus === "generating_prompt" ||
    currentStatus === "ready_prompt" ||
    currentStatus === "generating_image" ||
    currentStatus === "ready_image" ||
    currentStatus === "uploading";

  // 只有在没有正在生成且已有图片时，才显示图片
  // 如果正在生成中，即使有旧图片，也应该显示进度指示器
  const shouldShowImage = hasImage && !isInProgress;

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

  // Handle retry (for timeout/failed states, supports state recovery)
  const handleRetry = useCallback(async () => {
    // If currentPortraitId exists, use onRetry with portraitId for state recovery
    // Otherwise, fallback to onGenerate for new generation
    if (currentPortraitId && onRetry) {
      setIsActionLoading(true);
      try {
        await onRetry(currentPortraitId);
      } finally {
        setIsActionLoading(false);
      }
    } else if (onGenerate) {
      setIsActionLoading(true);
      try {
        await onGenerate();
      } finally {
        setIsActionLoading(false);
      }
    }
  }, [currentPortraitId, onRetry, onGenerate]);


  const canGenerate = (quota?.canGenerate ?? false) && (quota?.imageGenerationAvailable !== false);
  const imageGenerationUnavailable = quota?.imageGenerationAvailable === false;

  return (
    <div className="w-full">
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

      {/* Generating state - 优先显示进度指示器（包括重新生成时） */}
      {isBriefReady && isInProgress && (
        <GeneratingState currentStatus={currentStatus} />
      )}

      {/* Done state - 只有在没有正在生成时才显示已生成的图片 */}
      {isBriefReady && !isInProgress && shouldShowImage && (
        <DoneState
          currentImageUrl={currentImageUrl}
          currentPortraitId={currentPortraitId}
          currentStatus={currentStatus}
          canGenerate={canGenerate}
          isActionLoading={isActionLoading}
          quota={quota}
          isPro={isPro}
          onRegenerate={handleRegenerate}
          hasAnalysisResult={hasAnalysisResult}
        />
      )}

      {/* Failed state - 只有在没有正在生成且没有图片时才显示失败状态 */}
      {isBriefReady && !isInProgress && !hasImage && isFailed && (
        <FailedState
          generationError={generationError}
          onRetry={handleRetry}
          isActionLoading={isActionLoading}
        />
      )}

      {/* Ready state (default) - 没有图片且不在生成中时显示生成按钮 */}
      {isBriefReady && !isInProgress && !hasImage && !isFailed && (
        <ReadyState
          canGenerate={canGenerate}
          imageGenerationUnavailable={imageGenerationUnavailable}
          isActionLoading={isActionLoading}
          quota={quota}
          isPro={isPro}
          onGenerate={handleGenerate}
        />
      )}
    </div>
  );
}

/**
 * Generating State Component
 * Uses DaisyUI steps for consistent UI with Analysis progress indicator
 */
function GeneratingState({
  currentStatus,
}: {
  currentStatus: PortraitStatus | null;
}) {
  const { t } = useTranslation();

  const PORTRAIT_STAGES: {
    id: PortraitStatus;
    label: string;
  }[] = [
      { id: "generating_prompt", label: t("aidraw.stages.prompt", "Prompt") },
      { id: "generating_image", label: t("aidraw.stages.image", "Image") },
      { id: "uploading", label: t("aidraw.stages.upload", "Upload") },
    ];

  // Determine current stage index
  // If currentStatus is null but we're generating, default to first stage (generating_prompt)
  let currentStageIndex = -1;
  if (currentStatus) {
    // ready_prompt means prompt is ready, waiting for image generation (stage 2)
    // Map it to stage 1 (Image) since prompt stage is complete
    if (currentStatus === "ready_prompt") {
      currentStageIndex = 1; // Image generation stage
    } else if (currentStatus === "ready_image") {
      // ready_image means image is ready, waiting for upload (stage 3)
      // Map it to stage 2 (Upload) since image generation stage is complete
      currentStageIndex = 2; // Upload stage
    } else {
      currentStageIndex = PORTRAIT_STAGES.findIndex((s) => s.id === currentStatus);
    }
  } else {
    // Default to first stage if status is not yet available
    currentStageIndex = 0;
  }

  // If still not found, default to first stage
  if (currentStageIndex === -1) {
    currentStageIndex = 0;
  }

  return (
    <div className="w-full py-6">
      {/* DaisyUI Steps */}
      <ul className="steps steps-horizontal w-full">
        {PORTRAIT_STAGES.map((stageItem, index) => {
          const isActive = currentStageIndex === index;
          const isCompleted = currentStageIndex > index;

          let stepClass = "step";
          if (isCompleted) {
            stepClass += " step-primary";
          } else if (isActive) {
            stepClass += " step-primary";
          }

          return (
            <li
              key={stageItem.id}
              className={stepClass}
              data-content={isCompleted ? "✓" : undefined}
            >
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-medium">{stageItem.label}</span>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Skeleton screen below progress indicator using DaisyUI skeleton */}
      <div className="flex justify-center mt-8">
        <div className="w-full max-w-2xl space-y-6">

          {/* Card-like skeleton using DaisyUI card */}
          <div className="card bg-base-200 shadow-sm mt-6">
            <div className="card-body space-y-4">
              {/* Card title skeleton */}
              <div className="skeleton h-5 w-32" />

              {/* Card content skeleton */}
              <div className="space-y-2">
                <div className="skeleton h-3 w-full" />
                <div className="skeleton h-3 w-11/12" />
                <div className="skeleton h-3 w-10/12" />
                <div className="skeleton h-3 w-9/12" />
              </div>
            </div>
          </div>
        </div>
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
  currentStatus,
  canGenerate,
  isActionLoading,
  quota,
  isPro,
  onRegenerate,
  hasAnalysisResult,
}: {
  currentImageUrl: string;
  currentPortraitId?: string | null;
  currentStatus: PortraitStatus | null;
  canGenerate: boolean;
  isActionLoading: boolean;
  quota: QuotaInfo | null;
  isPro?: boolean;
  onRegenerate: () => void;
  hasAnalysisResult: boolean;
}) {
  const { t } = useTranslation();
  const [showTooltip, setShowTooltip] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);

  // 检查是否有可用的 AI portrait 结果（与 GitCard.tsx 的检查逻辑一致）
  const hasPortraitResult = !!currentPortraitId && currentStatus === "done";

  // 检查是否可以跳转（需要同时有 analysis 和 portrait 结果）
  const canGoToCard = hasAnalysisResult && hasPortraitResult;

  // 生成 tooltip 提示文本
  const getTooltipText = () => {
    if (!hasAnalysisResult && !hasPortraitResult) {
      return t("aidraw.goToCardTooltip.missingBoth", "请先生成 AI 分析和 AI 画像");
    }
    if (!hasAnalysisResult) {
      return t("aidraw.goToCardTooltip.missingAnalysis", "请先生成 AI 分析");
    }
    if (!hasPortraitResult) {
      return t("aidraw.goToCardTooltip.missingPortrait", "请先生成 AI 画像");
    }
    return "";
  };

  // 点击外部关闭 tooltip（移动端）
  useEffect(() => {
    if (!showTooltip) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setShowTooltip(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showTooltip]);

  const tooltipText = getTooltipText();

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
      <div className="flex flex-wrap justify-center gap-2 items-center mt-2">
        <button
          className="btn btn-ghost"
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

        <div
          ref={buttonRef}
          className="relative inline-flex"
          onMouseEnter={() => !canGoToCard && setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          onClick={() => !canGoToCard && setShowTooltip(!showTooltip)}
        >
          {canGoToCard ? (
            <Link
              to="/git-card?template=ai-portrait"
              className="btn btn-primary ml-2"
            >
              <span>{t("aidraw.goToCard", "Create Card")}</span>
              <svg className="w-4 h-4 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          ) : (
            <button
              className="btn btn-primary ml-2 opacity-50 cursor-not-allowed"
              disabled
            >
              <span>{t("aidraw.goToCard", "Create Card")}</span>
              <svg className="w-4 h-4 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          )}

          {/* Tooltip */}
          {showTooltip && tooltipText && (
            <div
              ref={tooltipRef}
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max max-w-xs"
              onMouseEnter={() => setShowTooltip(true)}
              onMouseLeave={() => setShowTooltip(false)}
            >
              <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-3 text-sm">
                <div className="text-base-content">{tooltipText}</div>
              </div>
            </div>
          )}
        </div>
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
  imageGenerationUnavailable,
  isActionLoading,
  quota,
  isPro,
  onGenerate,
}: {
  canGenerate: boolean;
  imageGenerationUnavailable: boolean;
  isActionLoading: boolean;
  quota: QuotaInfo | null;
  isPro?: boolean;
  onGenerate: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-3 py-4">
      {imageGenerationUnavailable && (
        <p className="text-sm text-warning text-center max-w-md">
          {t(
            "aidraw.imageUnavailable",
            "Image generation is temporarily unavailable. Configure OPENROUTER_API_KEY or AI_GATEWAY_API_KEY on the server."
          )}
        </p>
      )}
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
            {t("aidraw.generateImage")}
          </>
        ) : imageGenerationUnavailable ? (
          <>
            <LockIcon />
            {t("aidraw.imageUnavailableShort", "Image Unavailable")}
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
    <div className="text-xs text-base-content/60 text-center flex items-center justify-center gap-1.5">
      <span className="text-base-content/50">
        {t("aidraw.quota", "Quota")}:
      </span>
      <span>
        {isPro ? (
          <>
            <span className="text-primary font-medium">
              {formatProAiQuotaRemaining(quota)}
            </span>
            <span className="text-base-content/40">
              {t("aidraw.quotaRemaining", "left/mo")}
            </span>
          </>
        ) : (
          <span className="text-base-content/50">
            {t("aidraw.proOnly", "Pro only")}
          </span>
        )}
      </span>
      {quota.showUpgrade && !isPro && (
        <Link
          to="/subscription"
          className="text-primary hover:underline ml-1"
        >
          {t("aidraw.upgrade", "Upgrade")}
        </Link>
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


export default AIDrawSection;

