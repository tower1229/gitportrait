/**
 * ProTraitSection Component
 *
 * 主容器组件，展示四阶段 AI 分析结果
 * 支持三种状态：生成中、已完成、失败
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ProTraitSummary } from "./ProTraitSummary";
import { AnalyzerResults } from "./AnalyzerResults";
import { InsightDisplay } from "./InsightDisplay";
import { PortraitDisplay } from "./PortraitDisplay";
import type { ProTraitResult, ProTraitStatusResponse } from "@/shared/types/ai/portrait";

/**
 * Component Props
 */
interface ProTraitSectionProps {
  status: ProTraitStatusResponse["status"];
  result: ProTraitResult | null;
  error: string | null;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
  isPro?: boolean;
  isGenerating: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}

/**
 * 生成中状态组件
 */
function GeneratingState() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-8 gap-4">
      <span className="loading loading-spinner loading-lg text-primary"></span>
      <div className="text-center">
        <p className="font-semibold text-base-content">
          {t("portrait.generating.title", "Generating AI ProTrait...")}
        </p>
        <p className="text-sm text-base-content/60 mt-1">
          {t(
            "portrait.generating.description",
            "Four-stage analysis in progress"
          )}
        </p>
      </div>
      {/* 阶段进度指示器 */}
      <div className="flex items-center gap-2 text-xs text-base-content/50">
        <span className="badge badge-primary badge-xs">1</span>
        <span>Analyzer</span>
        <span>→</span>
        <span className="badge badge-ghost badge-xs">2</span>
        <span>Deep</span>
        <span>→</span>
        <span className="badge badge-ghost badge-xs">3</span>
        <span>Writer</span>
        <span>→</span>
        <span className="badge badge-ghost badge-xs">4</span>
        <span>Critic</span>
      </div>
    </div>
  );
}

/**
 * 格式化下次可用时间
 */
function formatNextTime(
  timestamp: number | undefined,
  locale: string
): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = timestamp - now.getTime();
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));

  if (diffHours <= 0) return "";
  if (diffHours < 24) {
    return locale.startsWith("zh")
      ? `${diffHours}小时后可用`
      : `Available in ${diffHours}h`;
  }
  return date.toLocaleDateString(locale.startsWith("zh") ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * 已完成状态组件
 */
function ReadyState({
  result,
  canRegenerate,
  nextRegenerateAt,
  isPro,
  isTriggering,
  onRegenerate,
}: {
  result: ProTraitResult;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="space-y-4">
      {/* 摘要卡片 - 显示最终文案 */}
      <ProTraitSummary
        finalText={result.finalText}
        processingTime={result.processingTime}
        pipelineVersion={result.pipelineVersion}
      />

      {/* 详情展开按钮 */}
      <button
        className="btn btn-ghost btn-sm w-full"
        onClick={() => setShowDetails(!showDetails)}
      >
        {showDetails ? (
          <>
            <ChevronUpIcon />
            {t("portrait.hideDetails", "Hide Details")}
          </>
        ) : (
          <>
            <ChevronDownIcon />
            {t("portrait.showDetails", "Show Details")}
          </>
        )}
      </button>

      {/* 详细分析结果 */}
      {showDetails && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* 12项分析结果 */}
          {result.analyzerOutput && result.analyzerOutput.length > 0 && (
            <AnalyzerResults items={result.analyzerOutput} />
          )}

          {/* 洞见文本 */}
          {result.insightText && (
            <InsightDisplay text={result.insightText} />
          )}

          {/* 画像文本 */}
          {result.portraitText && (
            <PortraitDisplay text={result.portraitText} />
          )}

          {/* Writer 原始文案 */}
          {result.writerText && (
            <details className="collapse collapse-arrow bg-base-200">
              <summary className="collapse-title text-sm font-medium">
                {t("portrait.writerText.label", "Original Writer Output")}
              </summary>
              <div className="collapse-content">
                <p className="text-sm text-base-content/70 whitespace-pre-wrap">
                  {result.writerText}
                </p>
              </div>
            </details>
          )}
        </div>
      )}

      {/* 重新生成按钮 (Pro only) */}
      {isPro && onRegenerate && (
        <button
          className="btn btn-outline btn-sm w-full"
          onClick={onRegenerate}
          disabled={!canRegenerate || isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("portrait.regenerating", "Regenerating...")}
            </>
          ) : canRegenerate ? (
            <>
              <RefreshIcon />
              {t("portrait.regenerate", "Regenerate ProTrait")}
            </>
          ) : (
            <>
              <ClockIcon />
              {formatNextTime(nextRegenerateAt, i18n.language) ||
                t("portrait.limitReached", "Daily limit reached")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * 失败状态组件
 */
function FailedState({
  error,
  isTriggering,
  onRegenerate,
}: {
  error: string | null;
  isTriggering: boolean;
  onRegenerate?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-6 gap-4">
      <div className="text-error">
        <ErrorIcon />
      </div>
      <div className="text-center">
        <p className="font-semibold text-error">
          {t("portrait.failed.title", "Generation Failed")}
        </p>
        <p className="text-sm text-base-content/60 mt-1 max-w-xs">
          {error ||
            t(
              "portrait.failed.description",
              "Something went wrong. Please try again."
            )}
        </p>
      </div>
      {/* 失败状态始终显示重试按钮，不限制 Pro 或冷却时间 */}
      {onRegenerate && (
        <button
          className="btn btn-error btn-outline btn-sm"
          onClick={onRegenerate}
          disabled={isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("portrait.retrying", "Retrying...")}
            </>
          ) : (
            <>
              <RefreshIcon />
              {t("portrait.retry", "Retry")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * 空状态组件
 */
function EmptyState() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-6 text-center">
      <div className="text-base-content/30 mb-2">
        <SparklesIcon />
      </div>
      <p className="text-sm text-base-content/50">
        {t(
          "portrait.empty",
          "AI ProTrait will be generated when your data refreshes"
        )}
      </p>
    </div>
  );
}

/**
 * ProTraitSection - 主组件
 */
export function ProTraitSection({
  status,
  result,
  error,
  canRegenerate,
  nextRegenerateAt,
  isPro,
  isGenerating,
  isTriggering,
  onRegenerate,
}: ProTraitSectionProps) {
  const { t } = useTranslation();

  return (
    <div className="card bg-base-100 shadow-sm">
      <div className="card-body">
        <h3 className="card-title text-lg flex items-center gap-2">
          <SparklesIcon />
          {t("portrait.title", "AI ProTrait")}
          <span className="badge badge-primary badge-xs">4-Stage</span>
        </h3>

        {/* 状态渲染 */}
        {status === null && <EmptyState />}
        {isGenerating && <GeneratingState />}
        {status === "done" && result && (
          <ReadyState
            result={result}
            canRegenerate={canRegenerate}
            nextRegenerateAt={nextRegenerateAt}
            isPro={isPro}
            isTriggering={isTriggering}
            onRegenerate={onRegenerate}
          />
        )}
        {status === "failed" && (
          <FailedState
            error={error}
            isTriggering={isTriggering}
            onRegenerate={onRegenerate}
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

function ClockIcon() {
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
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function ChevronUpIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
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

export default ProTraitSection;

