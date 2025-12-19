/**
 * PortraitSection Component
 *
 * 主容器组件，展示四阶段 AI 分析结果
 * 支持三种状态：生成中、已完成、失败
 * 包含五个 Tab：AI Analysis、Multi-Item Analysis、Insight Analysis、Gaze Analysis、AI Portrait
 */

import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { PortraitSummary } from "./PortraitSummary";
import { AnalyzerResults } from "./AnalyzerResults";
import { InsightDisplay } from "./InsightDisplay";
import { PortraitDisplay } from "./PortraitDisplay";
import type {
  PortraitAPIResult,
  PortraitStatusResponse,
  PortraitPipelineStage,
} from "@/shared/types/ai/portrait";
import type { PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";

/**
 * Component Props
 */
interface PortraitSectionProps {
  status: PortraitStatusResponse["status"]; // 向后兼容字段
  analysisStatus?: PortraitStatusResponse["analysisStatus"]; // AI生图功能独立化改造：分析状态
  stage?: PortraitPipelineStage;
  result: PortraitAPIResult | null;
  error: string | null;
  canRegenerate: boolean;
  isPro?: boolean;
  isGenerating: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
  // Data version info (PRD: AI分析配额优化与数据版本提示)
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  // AI 生图相关 props
  isBriefReady?: boolean;
  portraitQuota?: QuotaInfo | null;
  isPortraitGenerating?: boolean;
  portraitStatus?: PortraitStatus | null;
  portraitImageUrl?: string | null;
  portraitError?: string | null;
  onGenerateImage?: () => Promise<void>;
  onRegenerateImage?: () => Promise<void>;
  currentPortraitId?: string | null;
}

/**
 * 生成中状态组件
 */
function GeneratingState({ stage }: { stage?: PortraitPipelineStage }) {
  const { t } = useTranslation();
  const active: PortraitPipelineStage = stage || "analyzer";
  const activeIndex =
    active === "analyzer"
      ? 1
      : active === "insight"
        ? 2
        : active === "gaze"
          ? 3
          : 4; // writer

  const badgeClass = (idx: number) =>
    idx === activeIndex
      ? "badge badge-primary badge-xs"
      : "badge badge-ghost badge-xs";

  return (
    <div className="flex flex-col items-center justify-center py-8 gap-4">
      <span className="loading loading-spinner loading-lg text-primary"></span>
      <div className="text-center">
        <p className="font-semibold text-base-content">
          {t("portrait.generating.title", "Generating AI Portrait...")}
        </p>
        <p className="text-sm text-base-content/60 mt-1">
          {t(
            "portrait.generating.description",
            `Stage: ${active}`
          )}
        </p>
      </div>
      {/* 阶段进度指示器 - 四阶段流水线：Analyzer → Insight → Gaze → Writer */}
      <div className="flex items-center gap-2 text-xs text-base-content/50">
        <span className={badgeClass(1)}>1</span>
        <span>Analyzer</span>
        <span>→</span>
        <span className={badgeClass(2)}>2</span>
        <span>Insight</span>
        <span>→</span>
        <span className={badgeClass(3)}>3</span>
        <span>Gaze</span>
        <span>→</span>
        <span className={badgeClass(4)}>4</span>
        <span>Writer</span>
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
 * Tab 类型定义
 */
type TabType = "summary" | "analyzer" | "insight" | "gaze" | "portrait";

/**
 * Tab 空态提示组件
 */
function TabEmptyState() {
  return (
    <div className="bg-base-200 rounded-lg p-6 text-center">
      <p className="text-sm text-base-content/50">暂无数据</p>
      <p className="text-xs text-base-content/30 mt-1">
        这可能是旧版本数据，请点击下方按钮重新生成
      </p>
    </div>
  );
}

/**
 * 已完成状态组件 - Tabs 展示
 */
function ReadyState({
  result,
  canRegenerate,
  isPro,
  isTriggering,
  onRegenerate,
  // Data version info (PRD: AI分析配额优化与数据版本提示)
  analysisDataVersion,
  currentDataVersion,
  // AI 生图相关 props
  isBriefReady,
  portraitQuota,
  isPortraitGenerating,
  portraitStatus,
  portraitImageUrl,
  portraitError,
  onGenerateImage,
  onRegenerateImage,
  currentPortraitId,
}: {
  result: PortraitAPIResult;
  canRegenerate: boolean;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
  // Data version info
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  // AI 生图相关 props
  isBriefReady?: boolean;
  portraitQuota?: QuotaInfo | null;
  isPortraitGenerating?: boolean;
  portraitStatus?: PortraitStatus | null;
  portraitImageUrl?: string | null;
  portraitError?: string | null;
  onGenerateImage?: () => Promise<void>;
  onRegenerateImage?: () => Promise<void>;
  currentPortraitId?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState<TabType>("summary");

  // 计算可用的 tabs（包含 portrait tab）
  // 移动端图标更大，使用响应式大小
  const tabs: { id: TabType; label: string; icon: React.ReactNode; available: boolean }[] = [
    { id: "summary", label: t("portrait.tabs.summary", "AI Analysis"), icon: <SparklesIcon className="md:h-4 md:w-4 h-5 w-5" />, available: !!result.finalText },
    { id: "analyzer", label: t("portrait.tabs.analyzer", "Multi-Item Analysis"), icon: <ChartBarIcon className="md:h-4 md:w-4 h-5 w-5" />, available: (result.analyzerOutput?.length ?? 0) > 0 },
    { id: "insight", label: t("portrait.tabs.insight", "Insight Analysis"), icon: <LightBulbIcon className="md:h-4 md:w-4 h-5 w-5" />, available: !!result.insightText },
    { id: "gaze", label: t("portrait.tabs.gaze", "Gaze Analysis"), icon: <EyeIcon className="md:h-4 md:w-4 h-5 w-5" />, available: !!result.portraitText },
    { id: "portrait", label: t("portrait.tabs.portrait", "AI Portrait"), icon: <ImageIcon className="md:h-4 md:w-4 h-5 w-5" />, available: true },
  ];

  const availableTabs = tabs.filter(tab => tab.available);

  return (
    <div className="space-y-4">
      {/* GitHub 数据版本展示 - 类似 Git Insights 页面 */}
      {analysisDataVersion && (
        <div className="text-center">
          <p className="text-xs text-base-content/50">
            {i18n.language.startsWith("zh") ? "分析基于：" : "Analysis based on:"}{" "}
            <span className="font-mono text-primary/70">{analysisDataVersion}</span>
          </p>
        </div>
      )}

      {/* Tabs 导航 - 响应式设计：移动端只显示 icon，桌面端显示 icon + 文字 */}
      <div role="tablist" className="tabs tabs-boxed bg-base-200/50 justify-center md:justify-center border border-base-content/20 md:border-0 rounded-lg w-full overflow-hidden *:m-0 gap-0">
        {availableTabs.map((tab, index) => (
          <button
            key={tab.id}
            role="tab"
            className={`tab tab-sm flex items-center justify-center md:justify-start gap-1.5 transition-all flex-1 md:flex-none m-0 px-2 md:px-4 py-2 ${index === 0 ? "ml-0" : ""} ${index === availableTabs.length - 1 ? "mr-0" : ""} ${activeTab === tab.id
              ? "tab-active bg-primary text-primary-content font-semibold shadow-sm scale-105"
              : "hover:bg-base-300/50"
              } ${index < availableTabs.length - 1 ? "border-r border-base-content/10" : ""
              }`}
            onClick={() => setActiveTab(tab.id)}
            title={tab.label}
          >
            <span className={`shrink-0 ${activeTab === tab.id ? "scale-110" : ""}`}>
              {tab.icon}
            </span>
            <span className="hidden md:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab 内容 */}
      <div className="min-h-[200px] animate-in fade-in duration-200">
        {activeTab === "summary" && (
          <PortraitSummary
            finalText={result.finalText}
            processingTime={result.processingTime}
            pipelineVersion={result.pipelineVersion}
          />
        )}

        {activeTab === "analyzer" && (
          result.analyzerOutput && result.analyzerOutput.length > 0 ? (
            <AnalyzerResults items={result.analyzerOutput} />
          ) : (
            <TabEmptyState />
          )
        )}

        {activeTab === "insight" && (
          result.insightText ? (
            <InsightDisplay text={result.insightText} />
          ) : (
            <TabEmptyState />
          )
        )}

        {activeTab === "gaze" && (
          result.portraitText ? (
            <PortraitDisplay text={result.portraitText} />
          ) : (
            <TabEmptyState />
          )
        )}

        {activeTab === "portrait" && (
          <AIPortraitTabContent
            isBriefReady={isBriefReady ?? true}
            isPro={isPro}
            quota={portraitQuota ?? null}
            isGenerating={isPortraitGenerating ?? false}
            currentStatus={portraitStatus ?? null}
            currentImageUrl={portraitImageUrl ?? null}
            generationError={portraitError ?? null}
            onGenerate={onGenerateImage}
            onRegenerate={onRegenerateImage}
            currentPortraitId={currentPortraitId}
          />
        )}
      </div>

      {/* 新版本数据提示 (PRD: AI分析配额优化与数据版本提示) */}
      {/* 当 GitHub 数据版本与当前分析使用的版本不同时显示警告提示 */}
      {currentDataVersion &&
        analysisDataVersion &&
        currentDataVersion !== analysisDataVersion && (
          <div className="alert alert-warning shadow-sm">
            <div className="flex-1">
              <div className="text-sm">
                <p className="font-medium flex items-center gap-2">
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
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                  {i18n.language.startsWith("zh")
                    ? "新版本数据可用"
                    : "New data version available"}
                </p>
                <p className="text-xs text-base-content/70 mt-1">
                  {i18n.language.startsWith("zh") ? (
                    <>
                      当前 GitHub 数据版本：<span className="font-mono text-primary">
                        {currentDataVersion}
                      </span>
                      <br />
                      当前分析基于版本：<span className="font-mono">
                        {analysisDataVersion}
                      </span>
                    </>
                  ) : (
                    <>
                      Current GitHub data version:{" "}
                      <span className="font-mono text-primary">
                        {currentDataVersion}
                      </span>
                      <br />
                      Analysis based on version:{" "}
                      <span className="font-mono">{analysisDataVersion}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
            {isPro && onRegenerate && (
              <button
                className="btn btn-sm btn-primary"
                onClick={onRegenerate}
                disabled={!canRegenerate || isTriggering}
              >
                {isTriggering ? (
                  <>
                    <span className="loading loading-spinner loading-xs"></span>
                    {t("portrait.regenerating", "Regenerating...")}
                  </>
                ) : (
                  <>
                    <RefreshIcon />
                    {i18n.language.startsWith("zh")
                      ? "重新分析"
                      : "Regenerate Analysis"}
                  </>
                )}
              </button>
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
              {t("portrait.regenerate", "Regenerate Portrait")}
            </>
          ) : (
            <>
              {i18n.language.startsWith("zh")
                ? "配额已用尽"
                : "Quota exhausted"}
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
 * AI Portrait Tab 内容组件
 */
function AIPortraitTabContent({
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
}: {
  isBriefReady: boolean;
  isPro?: boolean;
  quota: QuotaInfo | null;
  isGenerating: boolean;
  currentStatus: PortraitStatus | null;
  currentImageUrl: string | null;
  generationError: string | null;
  onGenerate?: () => Promise<void>;
  onRegenerate?: () => Promise<void>;
  currentPortraitId?: string | null;
}) {
  const { t } = useTranslation();
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Determine current state
  const hasImage = !!currentImageUrl;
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

  // Not ready state
  if (!isBriefReady) {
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

  // Generating state
  if (isInProgress) {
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
            {statusText[currentStatus as string] || t("aidraw.status.processing", "Processing...")}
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

  // Failed state
  if (isFailed) {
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
            {generationError || t("aidraw.failed.description", "Something went wrong. Please try again.")}
          </p>
        </div>
        <button
          className="btn btn-outline btn-error btn-sm"
          onClick={handleGenerate}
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

  // Done state
  if (isDone && currentImageUrl) {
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
            onClick={handleCopy}
            title={t("aidraw.copy", "Copy")}
          >
            <CopyIcon />
            {t("aidraw.copy", "Copy")}
          </button>

          <button
            className="btn btn-sm btn-ghost"
            onClick={handleDownload}
            title={t("aidraw.download", "Download")}
          >
            <DownloadIcon />
            {t("aidraw.download", "Download")}
          </button>

          <button
            className="btn btn-sm btn-outline btn-primary"
            onClick={handleRegenerate}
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

  // Ready state (default)
  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <button
        className="btn btn-primary btn-wide"
        onClick={handleGenerate}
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

/**
 * 空状态组件
 */
function EmptyState({
  isTriggering,
  onRegenerate,
}: {
  isTriggering: boolean;
  onRegenerate?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-6 gap-4 text-center">
      <div className="text-base-content/30">
        <SparklesIcon />
      </div>
      <p className="text-sm text-base-content/50">
        {t(
          "portrait.empty",
          "Generate your personalized AI analysis"
        )}
      </p>
      {onRegenerate && (
        <button
          className="btn btn-primary btn-sm"
          onClick={onRegenerate}
          disabled={isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("portrait.generating", "Generating...")}
            </>
          ) : (
            <>
              <SparklesIcon />
              {t("portrait.generate", "Generate Portrait")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * 需要升级/重新生成状态组件
 * 用于已完成但没有 4-Stage 分析结果的老记录
 */
function NeedsRegenerationState({
  isTriggering,
  onRegenerate,
}: {
  isTriggering: boolean;
  onRegenerate?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-6 gap-4">
      <div className="text-warning">
        <SparklesIcon />
      </div>
      <div className="text-center">
        <p className="font-semibold text-base-content">
          {t("portrait.needsRegeneration.title", "New Analysis Available")}
        </p>
        <p className="text-sm text-base-content/60 mt-1 max-w-xs">
          {t(
            "portrait.needsRegeneration.description",
            "Your profile now supports our enhanced 4-Stage AI analysis. Regenerate to unlock detailed insights."
          )}
        </p>
      </div>
      {onRegenerate && (
        <button
          className="btn btn-primary btn-sm"
          onClick={onRegenerate}
          disabled={isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("portrait.regenerating", "Regenerating...")}
            </>
          ) : (
            <>
              <RefreshIcon />
              {t("portrait.generateNew", "Generate Portrait")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * PortraitSection - 主组件
 */
export function PortraitSection({
  status,
  analysisStatus, // AI生图功能独立化改造：优先使用 analysisStatus
  stage,
  result,
  error,
  canRegenerate,
  isPro,
  isGenerating,
  isTriggering,
  onRegenerate,
  // Data version info (PRD: AI分析配额优化与数据版本提示)
  analysisDataVersion,
  currentDataVersion,
  // AI 生图相关 props
  isBriefReady,
  portraitQuota,
  isPortraitGenerating,
  portraitStatus,
  portraitImageUrl,
  portraitError,
  onGenerateImage,
  onRegenerateImage,
  currentPortraitId,
}: PortraitSectionProps) {
  const { t } = useTranslation();

  // AI生图功能独立化改造：优先使用 analysisStatus 来判断分析状态
  // 如果 analysisStatus 不存在，则使用 status（向后兼容）
  const effectiveAnalysisStatus = analysisStatus ?? status;

  return (
    <div className="card bg-base-100 shadow-sm">
      <h3 className="card-title text-2xl flex items-center justify-center gap-2">
        <SparklesIcon />
        {t("portrait.title", "AI Portrait")}
      </h3>

      {/* 状态渲染 - 使用 effectiveAnalysisStatus 而不是 status */}
      {/* AI生图功能独立化改造：分析状态和图片状态完全独立，只根据分析状态显示界面 */}
      {effectiveAnalysisStatus === null && (
        <EmptyState
          isTriggering={isTriggering}
          onRegenerate={onRegenerate}
        />
      )}
      {(isGenerating || effectiveAnalysisStatus === "generating") && <GeneratingState stage={stage} />}
      {effectiveAnalysisStatus === "done" && result && (
        <ReadyState
          result={result}
          canRegenerate={canRegenerate}
          isPro={isPro}
          isTriggering={isTriggering}
          onRegenerate={onRegenerate}
          // Data version info (PRD: AI分析配额优化与数据版本提示)
          analysisDataVersion={analysisDataVersion}
          currentDataVersion={currentDataVersion}
          // AI 生图相关 props
          isBriefReady={isBriefReady}
          portraitQuota={portraitQuota}
          isPortraitGenerating={isPortraitGenerating}
          portraitStatus={portraitStatus}
          portraitImageUrl={portraitImageUrl}
          portraitError={portraitError}
          onGenerateImage={onGenerateImage}
          onRegenerateImage={onRegenerateImage}
          currentPortraitId={currentPortraitId}
        />
      )}
      {/* 老版本记录：analysisStatus === done 但没有 4-Stage result */}
      {effectiveAnalysisStatus === "done" && !result && (
        <NeedsRegenerationState
          isTriggering={isTriggering}
          onRegenerate={onRegenerate}
        />
      )}
      {/* AI 分析失败：analysisStatus === "failed" 且没有 result */}
      {effectiveAnalysisStatus === "failed" && !result && (
        <FailedState
          error={error}
          isTriggering={isTriggering}
          onRegenerate={onRegenerate}
        />
      )}
    </div>
  );
}

// =================================================================
// Icons
// =================================================================

function SparklesIcon({ className }: { className?: string } = {}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className || "h-5 w-5"}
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

function ImageIcon({ className }: { className?: string } = {}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className || "h-4 w-4"}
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

function ChartBarIcon({ className }: { className?: string } = {}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className || "h-4 w-4"}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
      />
    </svg>
  );
}

function LightBulbIcon({ className }: { className?: string } = {}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className || "h-4 w-4"}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
      />
    </svg>
  );
}

function EyeIcon({ className }: { className?: string } = {}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className || "h-4 w-4"}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
      />
    </svg>
  );
}

function LockIcon() {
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

export default PortraitSection;
