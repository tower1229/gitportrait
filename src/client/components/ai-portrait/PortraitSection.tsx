/**
 * PortraitSection Component
 *
 * Simplified component for AI Portrait Draw (image generation only).
 * Removed all analysis-related logic - analysis is now handled by AnalysisSection.
 */

import { useTranslation } from "react-i18next";
import { AIDrawSection } from "./AIDrawSection";
import type { PortraitStatus, QuotaInfo } from "../../hooks/use-portrait";

/**
 * Component Props
 */
interface PortraitSectionProps {
  // Portrait image generation props
  isBriefReady: boolean;
  portraitQuota?: QuotaInfo | null;
  isPortraitGenerating?: boolean;
  portraitStatus?: PortraitStatus | null;
  portraitImageUrl?: string | null;
  portraitError?: string | null;
  onGenerateImage?: () => Promise<void>;
  onRegenerateImage?: () => Promise<void>;
  onRetryImage?: (portraitId: string) => Promise<void>;
  currentPortraitId?: string | null;
  isPro?: boolean;
  /** 是否有可用的 AI analysis 结果 */
  hasAnalysisResult?: boolean;
}

/**
 * PortraitSection - Main component for AI Portrait Draw
 */
export function PortraitSection({
  isBriefReady,
  portraitQuota,
  isPortraitGenerating,
  portraitStatus,
  portraitImageUrl,
  portraitError,
  onGenerateImage,
  onRegenerateImage,
  onRetryImage,
  currentPortraitId,
  isPro,
  hasAnalysisResult = false,
}: PortraitSectionProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6 mt-12 border-t border-base-content/10 pt-8">
      <div className="flex items-center gap-3 pb-2">
        <div className="bg-primary/10 p-2 rounded-full text-primary">
          <ImageIcon />
        </div>
        <h2 className="text-xl font-semibold tracking-tight">
          {t("portrait.title", "AI Portrait Draw")}
        </h2>
      </div>

      <div className="px-1 md:px-2">
        <AIDrawSection
          isBriefReady={isBriefReady}
          isPro={isPro}
          quota={portraitQuota ?? null}
          isGenerating={isPortraitGenerating ?? false}
          currentStatus={portraitStatus ?? null}
          currentImageUrl={portraitImageUrl ?? null}
          generationError={portraitError ?? null}
          onGenerate={onGenerateImage}
          onRegenerate={onRegenerateImage}
          onRetry={onRetryImage}
          currentPortraitId={currentPortraitId}
          hasAnalysisResult={hasAnalysisResult}
        />
      </div>
    </div>
  );
}

// =================================================================
// Icons
// =================================================================

function ImageIcon({ className }: { className?: string } = {}) {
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
        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}

export default PortraitSection;
