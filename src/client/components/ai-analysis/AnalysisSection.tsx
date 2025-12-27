/**
 * AnalysisSection Component
 *
 * Main container component for AI Analysis results.
 * Displays 4-stage analysis pipeline results with tabs.
 * Supports three states: generating, completed, failed.
 * Contains four tabs: Summary, Multi-Item Analysis, Insight Analysis, Gaze Analysis.
 */

import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { PortraitSummary } from "../ai-portrait/PortraitSummary";
import { AnalyzerResults } from "../ai-portrait/AnalyzerResults";
import { InsightDisplay } from "../ai-portrait/InsightDisplay";
import { PortraitDisplay } from "../ai-portrait/PortraitDisplay";
import { AnalysisHeader } from "./AnalysisHeader";
import { AnalysisProgressIndicator } from "./AnalysisProgressIndicator";
import type {
  AnalysisStatus,
  AnalysisStage,
  AnalysisResult,
} from "@/shared/types/ai/analysis";

/**
 * Component Props
 */
interface AnalysisSectionProps {
  status: AnalysisStatus;
  stage?: AnalysisStage;
  result: AnalysisResult | null;
  error: string | null;
  canRegenerate: boolean;
  isPro?: boolean;
  isGenerating: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
  // Data version info
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  // Progress
  progress?: number;
}

/**
 * Generating state component
 */
function GeneratingState({
  stage,
  progress,
}: {
  stage?: AnalysisStage;
  progress?: number;
}) {
  const { t } = useTranslation();

  return (
    <div className="card-body">
      <AnalysisProgressIndicator stage={stage} progress={progress} />

      {/* Skeleton screen below progress indicator using DaisyUI skeleton */}
      <div className="flex justify-center mt-8">
        <div className="w-full max-w-2xl space-y-6">
          {/* Title skeleton */}
          <div className="skeleton h-6 rounded-lg w-48 mx-auto" />

          {/* Content skeleton - paragraph lines */}
          <div className="space-y-3 px-4">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6 mx-auto" />
            <div className="skeleton h-4 w-4/6 mx-auto" />
          </div>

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
 * Failed state component
 */
function FailedState({
  error,
  onRegenerate,
  isTriggering,
}: {
  error: string | null;
  onRegenerate?: () => void;
  isTriggering?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="card-body">
      <div className="bg-error/10 border border-error/20 rounded-lg p-6 text-center">
        <div className="text-error mb-2">
          <svg
            className="w-8 h-8 mx-auto"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </div>
        <p className="text-sm font-medium text-error mb-1">
          {t("analysis.failed", "Analysis failed")}
        </p>
        {error && (
          <p className="text-xs text-base-content/60 mt-2 mb-4">{error}</p>
        )}
        {onRegenerate && (
          <button
            className="btn btn-outline btn-error btn-sm mt-2"
            onClick={onRegenerate}
            disabled={isTriggering}
          >
            {isTriggering ? (
              <>
                <span className="loading loading-spinner loading-xs"></span>
                {t("analysis.retrying", "Retrying...")}
              </>
            ) : (
              <>
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                {t("analysis.retry", "Retry")}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Empty state component
 */
function EmptyState({
  isTriggering,
  onRegenerate,
}: {
  isTriggering?: boolean;
  onRegenerate?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="card-body">
      <div className="bg-base-200 rounded-lg p-6 text-center">
        <p className="text-sm text-base-content/50 mb-4">
          {t("analysis.empty", "No analysis available. Start your first analysis!")}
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
                {t("analysis.generating", "Generating...")}
              </>
            ) : (
              <>
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
                  />
                </svg>
                {t("analysis.generate", "Generate Analysis")}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Tab empty state
 */
function TabEmptyState() {
  const { t } = useTranslation();

  return (
    <div className="bg-base-200 rounded-lg p-4 text-center">
      <p className="text-sm text-base-content/50">
        {t("analysis.tabEmpty", "No data available for this tab")}
      </p>
    </div>
  );
}

/**
 * Completed state component - Tabs display
 */
function ReadyState({
  result,
  canRegenerate,
  isPro,
  isTriggering,
  onRegenerate,
  analysisDataVersion,
  currentDataVersion,
}: {
  result: AnalysisResult;
  canRegenerate: boolean;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
}) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<
    "summary" | "analyzer" | "insight" | "gaze"
  >("analyzer");

  type TabType = "summary" | "analyzer" | "insight" | "gaze";

  const tabs: {
    id: TabType;
    label: string;
    icon: React.ReactNode;
    available: boolean;
  }[] = [
      {
        id: "analyzer",
        label: t("analysis.tabs.analyzer", "Multi-Item Analysis"),
        icon: (
          <svg
            className="md:h-4 md:w-4 h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            />
          </svg>
        ),
        available: (result.analyzerOutput?.length ?? 0) > 0,
      },
      {
        id: "insight",
        label: t("analysis.tabs.insight", "Insight Analysis"),
        icon: (
          <svg
            className="md:h-4 md:w-4 h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        ),
        available: !!result.insightText,
      },
      {
        id: "gaze",
        label: t("analysis.tabs.gaze", "Gaze Analysis"),
        icon: (
          <svg
            className="md:h-4 md:w-4 h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
            />
          </svg>
        ),
        available: !!result.portraitText,
      },
      {
        id: "summary",
        label: t("analysis.tabs.summary", "AI Sloan"),
        icon: (
          <svg
            className="md:h-4 md:w-4 h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        ),
        available: !!result.finalText,
      },
    ];

  const availableTabs = tabs.filter((tab) => tab.available);

  return (
    <div className="card-body space-y-4">
      {/* Header with data version and regenerate button */}
      <AnalysisHeader
        analysisDataVersion={analysisDataVersion}
        currentDataVersion={currentDataVersion}
        canRegenerate={canRegenerate}
        isPro={isPro}
        isTriggering={isTriggering}
        onRegenerate={onRegenerate}
      />

      {/* Tabs navigation */}
      <div
        role="tablist"
        className="tabs tabs-boxed bg-base-200/50 justify-center md:justify-center border border-base-content/20 md:border-0 rounded-lg w-full overflow-hidden *:m-0 gap-0"
      >
        {availableTabs.map((tab, index) => (
          <button
            key={tab.id}
            role="tab"
            className={`tab tab-sm flex items-center justify-center md:justify-start gap-1.5 transition-all flex-1 md:flex-none m-0 px-2 md:px-4 py-2 ${index === 0 ? "ml-0" : ""
              } ${index === availableTabs.length - 1 ? "mr-0" : ""} ${activeTab === tab.id
                ? "tab-active bg-primary text-primary-content font-semibold shadow-sm scale-105"
                : "hover:bg-base-300/50"
              } ${index < availableTabs.length - 1
                ? "border-r border-base-content/10"
                : ""
              }`}
            onClick={() => setActiveTab(tab.id)}
            title={tab.label}
          >
            <span
              className={`shrink-0 ${activeTab === tab.id ? "scale-110" : ""}`}
            >
              {tab.icon}
            </span>
            <span className="hidden md:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="min-h-[200px] animate-in fade-in duration-200">
        {activeTab === "summary" && (
          <PortraitSummary
            finalText={result.finalText}
            processingTime={result.processingTime}
            pipelineVersion={result.pipelineVersion}
          />
        )}

        {activeTab === "analyzer" &&
          (result.analyzerOutput && result.analyzerOutput.length > 0 ? (
            <AnalyzerResults items={result.analyzerOutput} />
          ) : (
            <TabEmptyState />
          ))}

        {activeTab === "insight" &&
          (result.insightText ? (
            <InsightDisplay text={result.insightText} />
          ) : (
            <TabEmptyState />
          ))}

        {activeTab === "gaze" &&
          (result.portraitText ? (
            <PortraitDisplay text={result.portraitText} />
          ) : (
            <TabEmptyState />
          ))}
      </div>
    </div>
  );
}

/**
 * Main AnalysisSection component
 */
export function AnalysisSection({
  status,
  stage,
  result,
  error,
  canRegenerate,
  isPro,
  isGenerating,
  isTriggering,
  onRegenerate,
  analysisDataVersion,
  currentDataVersion,
  progress,
}: AnalysisSectionProps) {
  const { t } = useTranslation();

  // Determine effective status
  const effectiveStatus: AnalysisStatus =
    status === "generating" || status === "analyzer" || status === "insight" || status === "gaze" || status === "writer"
      ? "generating"
      : status;

  // Render based on status
  return (
    <div className="card bg-base-100 shadow-sm">
      <h3 className="card-title text-2xl flex items-center justify-center gap-2">
        <svg
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
          />
        </svg>
        {t("analysis.title", "AI Analysis")}
      </h3>

      {effectiveStatus === "generating" && (
        <GeneratingState stage={stage} progress={progress} />
      )}

      {effectiveStatus === "failed" && (
        <FailedState
          error={error}
          onRegenerate={onRegenerate}
          isTriggering={isTriggering}
        />
      )}

      {effectiveStatus === "done" && result && (
        <ReadyState
          result={result}
          canRegenerate={canRegenerate}
          isPro={isPro}
          isTriggering={isTriggering}
          onRegenerate={onRegenerate}
          analysisDataVersion={analysisDataVersion}
          currentDataVersion={currentDataVersion}
        />
      )}

      {(effectiveStatus === "idle" || (effectiveStatus === "done" && !result)) && (
        <EmptyState isTriggering={isTriggering} onRegenerate={onRegenerate} />
      )}
    </div>
  );
}

