/**
 * AIBriefSection Component
 *
 * Three-state UI component for AI Brief display:
 * 1. Generating - Shows loading animation with progress
 * 2. Ready - Displays tagline and imagePrompt
 * 3. Failed - Shows error with retry button
 */

import { useTranslation } from "react-i18next";
import type { AIBriefStatus } from "../../hooks/use-ai-brief";

/**
 * Component Props
 */
interface AIBriefSectionProps {
  status: AIBriefStatus["status"] | null;
  brief: AIBriefStatus["brief"] | null;
  error: string | null;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
  isPro?: boolean;
  isGenerating: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}

/**
 * Generating State Component
 */
function GeneratingState() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-8 gap-4">
      <span className="loading loading-spinner loading-lg text-primary"></span>
      <div className="text-center">
        <p className="font-semibold text-base-content">
          {t("aibrief.generating.title", "Generating AI Brief...")}
        </p>
        <p className="text-sm text-base-content/60 mt-1">
          {t("aibrief.generating.description", "Analyzing your GitHub profile")}
        </p>
      </div>
    </div>
  );
}

/**
 * Format next available time
 */
function formatNextTime(timestamp: number | undefined, locale: string): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = timestamp - now.getTime();
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));

  if (diffHours <= 0) return "";
  if (diffHours < 24) {
    return locale.startsWith("zh") ? `${diffHours}小时后可用` : `Available in ${diffHours}h`;
  }
  return date.toLocaleDateString(locale.startsWith("zh") ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Ready State Component
 */
function ReadyState({
  brief,
  canRegenerate,
  nextRegenerateAt,
  isPro,
  isTriggering,
  onRegenerate,
}: {
  brief: AIBriefStatus["brief"];
  canRegenerate: boolean;
  nextRegenerateAt?: number;
  isPro?: boolean;
  isTriggering: boolean;
  onRegenerate?: () => void;
}) {
  const { t, i18n } = useTranslation();

  if (!brief) return null;

  // Select language based on current locale
  const isZh = i18n.language?.startsWith("zh");
  const displayTagline = isZh && brief.taglineZh ? brief.taglineZh : brief.tagline;
  const displayWhy = isZh && brief.whyZh ? brief.whyZh : brief.why;

  return (
    <div className="space-y-4">
      {/* Tagline */}
      <div className="bg-base-200 rounded-lg p-4">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-base-content/50 mb-2">
          {t("aibrief.tagline.label", "AI Tagline")}
        </h4>
        <p className="text-lg font-medium text-base-content leading-relaxed">
          "{displayTagline}"
        </p>
        {displayWhy && (
          <p className="text-sm text-base-content/60 mt-2 italic">
            {displayWhy}
          </p>
        )}
      </div>

      {/* Image Prompt (collapsed by default) */}
      <details className="collapse collapse-arrow bg-base-200">
        <summary className="collapse-title text-sm font-medium">
          {t("aibrief.imagePrompt.label", "Image Prompt")}
        </summary>
        <div className="collapse-content">
          <p className="text-sm text-base-content/70 whitespace-pre-wrap">
            {brief.imagePrompt}
          </p>
          <div className="flex items-center gap-2 mt-2 text-xs text-base-content/50">
            <span className="badge badge-ghost badge-sm">
              {brief.promptVersion}
            </span>
          </div>
        </div>
      </details>

      {/* Regenerate Button (Pro only) */}
      {isPro && onRegenerate && (
        <button
          className="btn btn-outline btn-sm w-full"
          onClick={onRegenerate}
          disabled={!canRegenerate || isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("aibrief.regenerating", "Regenerating...")}
            </>
          ) : canRegenerate ? (
            <>
              <RefreshIcon />
              {t("aibrief.regenerate", "Regenerate AI Brief")}
            </>
          ) : (
            <>
              <ClockIcon />
              {formatNextTime(nextRegenerateAt, i18n.language) || t("aibrief.limitReached", "Daily limit reached")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * Failed State Component
 */
function FailedState({
  error,
  canRegenerate,
  isPro,
  isTriggering,
  onRegenerate,
}: {
  error: string | null;
  canRegenerate: boolean;
  isPro?: boolean;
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
          {t("aibrief.failed.title", "Generation Failed")}
        </p>
        <p className="text-sm text-base-content/60 mt-1 max-w-xs">
          {error || t("aibrief.failed.description", "Something went wrong. Please try again.")}
        </p>
      </div>
      {isPro && canRegenerate && onRegenerate && (
        <button
          className="btn btn-error btn-outline btn-sm"
          onClick={onRegenerate}
          disabled={isTriggering}
        >
          {isTriggering ? (
            <>
              <span className="loading loading-spinner loading-xs"></span>
              {t("aibrief.retrying", "Retrying...")}
            </>
          ) : (
            <>
              <RefreshIcon />
              {t("aibrief.retry", "Retry")}
            </>
          )}
        </button>
      )}
    </div>
  );
}

/**
 * Empty State Component
 */
function EmptyState() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-6 text-center">
      <div className="text-base-content/30 mb-2">
        <SparklesIcon />
      </div>
      <p className="text-sm text-base-content/50">
        {t("aibrief.empty", "AI Brief will be generated when your data refreshes")}
      </p>
    </div>
  );
}

/**
 * AIBriefSection - Main Component
 */
export function AIBriefSection({
  status,
  brief,
  error,
  canRegenerate,
  nextRegenerateAt,
  isPro,
  isGenerating,
  isTriggering,
  onRegenerate,
}: AIBriefSectionProps) {
  const { t } = useTranslation();

  return (
    <div className="card bg-base-100 shadow-sm">
      <div className="card-body">
        <h3 className="card-title text-lg flex items-center gap-2">
          <SparklesIcon />
          {t("aibrief.title", "AI Brief")}
        </h3>

        {/* State-based rendering */}
        {status === null && <EmptyState />}
        {isGenerating && <GeneratingState />}
        {(status === "ready_prompt" || status === "done") && brief && (
          <ReadyState
            brief={brief}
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
            canRegenerate={canRegenerate}
            isPro={isPro}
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

export default AIBriefSection;

