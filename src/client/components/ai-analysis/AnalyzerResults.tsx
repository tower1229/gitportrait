/**
 * AnalyzerResults Component
 *
 * Displays analysis results in a three-tier information hierarchy:
 * - Tier 1 (default expanded): Core information (development activity, time habits, project direction, open source contribution)
 * - Tier 3 (default collapsed): Detailed information (behavior details)
 */

import { useTranslation } from "react-i18next";
import { useMemo, useState, useEffect, useRef } from "react";
import { Info } from "lucide-react";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { Tier1Info } from "./Tier1Info";
import { Tier2Info } from "./Tier2Info";
import { Tier3Info } from "./Tier3Info";
import { getDisplayText } from "@/lib/utils/analyzer-formatter";
import { useDataValidity } from "@/hooks/use-data-validity";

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
  const { data: validityData } = useDataValidity();
  const timeStatsSummary = validityData?.extendedData?.timeStatsSummary;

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
    <div className={lightMode ? "" : "sm:bg-base-200 sm:rounded-lg sm:p-4"}>
      <div className="space-y-4">
        {/* Tier 1: Core Information (default expanded) - includes open source contribution for better layout */}
        {validItems.length > 0 && (
          <Tier1Info
            items={validItems}
            lightMode={lightMode}
            timeStatsSummary={timeStatsSummary}
          />
        )}

        {/* Personality Analysis (LLM Analysis, displayed separately) */}
        {personalityItem && (
          <div
            className={
              lightMode
                ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
                : "p-3 bg-base-100 rounded-lg border border-base-300"
            }
          >
            <div className="text-xs text-base-content/50 mb-2 flex items-center gap-1">
              <span>{t("portrait.analyzer.personalityAnalysis", "人格分析")}</span>
              <LLMDataBasisIcon />
            </div>
            <div className="font-medium text-base-content whitespace-pre-line">
              {getDisplayText(personalityItem, locale).display}
            </div>
          </div>
        )}

        {/* Tier 2: Medium Importance Information (default collapsed) */}
        {validItems.length > 0 && (
          <Tier2Info
            items={validItems}
            lightMode={lightMode}
            timeStatsSummary={timeStatsSummary}
          />
        )}

        {/* Tier 3: Detailed Information (default collapsed) - moved to bottom */}
        {validItems.length > 0 && (
          <Tier3Info items={validItems} lightMode={lightMode} />
        )}
      </div>
    </div>
  );
}

/**
 * LLM Data Basis Icon with Tooltip Component
 */
function LLMDataBasisIcon() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Click outside to close tooltip (mobile)
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex items-center cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => {
          setTimeout(() => setIsOpen(false), 100);
        }}
        aria-label={t("portrait.analyzer.llmDataBasisAriaLabel", "LLM data basis explanation")}
      >
        <Info className="h-3 w-3 text-base-content/50 hover:text-base-content/70 transition-colors" />
      </button>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 w-[50vw] max-w-[300px]"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-2">
            <div className="text-xs text-base-content/70 leading-relaxed wrap-break-word">
              {t(
                "portrait.analyzer.llmDataBasis",
                "Based on GitHub repository README content, extracting personality traits through AI analysis."
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

