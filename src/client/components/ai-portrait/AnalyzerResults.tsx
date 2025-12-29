/**
 * AnalyzerResults Component
 *
 * Displays analysis results in a three-tier information hierarchy:
 * - Tier 1 (default expanded): Core information (development activity, time habits, project direction)
 * - Tier 2 (default expanded): Supporting information (open source contribution)
 * - Tier 3 (default collapsed): Detailed information (behavior details, data source)
 */

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { Tier1Info } from "./Tier1Info";
import { Tier2Info } from "./Tier2Info";
import { Tier3Info } from "./Tier3Info";
import { getDisplayText } from "@/lib/utils/analyzer-formatter";

interface AnalyzerResultsProps {
  items: AnalysisItem[];
  lightMode?: boolean;
}

/**
 * Main AnalyzerResults Component
 */
export function AnalyzerResults({
  items,
  lightMode = false,
}: AnalyzerResultsProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  // Filter valid items (exclude personality_analysis which is displayed separately)
  const validItems = useMemo(() => {
    return items.filter((item) => item.name !== "personality_analysis");
  }, [items]);

  // Get personality analysis item (LLM analysis, displayed separately)
  const personalityItem = useMemo(() => {
    return items.find((item) => item.name === "personality_analysis");
  }, [items]);

  // If no items, show no data
  if (validItems.length === 0 && !personalityItem) {
    return (
      <div
        className={
          lightMode ? "" : "bg-base-200 rounded-lg p-4"
        }
      >
        <div className="text-sm text-base-content/50 text-center">
          {t("portrait.panel.noData")}
        </div>
      </div>
    );
  }

  return (
    <div className={lightMode ? "" : "bg-base-200 rounded-lg p-4"}>
      <div className="space-y-4">
        {/* Tier 1: Core Information (default expanded) - includes open source contribution for better layout */}
        {validItems.length > 0 && (
          <Tier1Info items={validItems} lightMode={lightMode} />
        )}

        {/* Tier 3: Detailed Information (default collapsed) */}
        {validItems.length > 0 && (
          <Tier3Info items={validItems} lightMode={lightMode} />
        )}

        {/* Personality Analysis (LLM Analysis, displayed separately) */}
        {personalityItem && (
          <div className="mt-4">
            <p className="text-xs text-base-content/40 mb-2 flex items-center gap-1">
              <SparklesIcon />
              {t("portrait.analyzer.llm", "LLM Analysis")}
            </p>
            <div
              className={
                lightMode
                  ? "p-2 bg-base-100/60 rounded text-sm"
                  : "p-2 bg-base-100 rounded text-sm"
              }
            >
              <div className="text-xs text-base-content/50 mb-1">
                {t("portrait.analyzer.llm", "LLM Analysis")}
              </div>
              <div className="font-medium text-base-content whitespace-pre-line">
                {getDisplayText(personalityItem, locale).display}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Icons
function SparklesIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-3 w-3"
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
