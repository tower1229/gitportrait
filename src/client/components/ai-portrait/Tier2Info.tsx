/**
 * Tier2Info Component
 *
 * Displays tier 2 information (default expanded):
 * - Open Source & Influence (open_source_contribution + star_to_follower_ratio)
 */

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { getDisplayText } from "@/lib/utils/analyzer-formatter";
import { ValueTooltip } from "./ValueTooltip";
import { formatFieldName } from "@/lib/utils/analyzer-formatter";

interface Tier2InfoProps {
  items: AnalysisItem[];
  lightMode?: boolean;
}

/**
 * Open Source & Influence Component
 */
function OpenSourceContribution({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const contributionItem = items.find(
    (item) => item.name === "open_source_contribution"
  );
  const ratioItem = items.find(
    (item) => item.name === "star_to_follower_ratio"
  );

  const contributionDisplay = useMemo(() => {
    if (!contributionItem) return null;
    return getDisplayText(contributionItem, locale);
  }, [contributionItem, locale]);

  const ratioDisplay = useMemo(() => {
    if (!ratioItem) return null;
    return getDisplayText(ratioItem, locale);
  }, [ratioItem, locale]);

  // If both are missing, show insufficient data
  if (!contributionItem && !ratioItem) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300 mt-4"
            : "p-3 bg-base-100 rounded-lg border border-base-300 mt-4"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier2.openSource.title")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.insufficientData")}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        lightMode
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300 mt-4"
          : "p-3 bg-base-100 rounded-lg border border-base-300 mt-4"
      }
    >
      <div className="text-xs text-base-content/50 mb-2">
        {t("portrait.panel.tier2.openSource.title")}
      </div>
      <div className="space-y-1">
        {contributionDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier2.openSource.contribution.label")}:
            </div>
            <ValueTooltip
              rawValue={contributionDisplay.raw}
              fieldName={formatFieldName("open_source_contribution")}
            >
              <div className="text-sm font-medium text-base-content">
                {contributionDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
        {ratioDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier2.openSource.communityFeedback.label")}:
            </div>
            <ValueTooltip
              rawValue={ratioDisplay.raw}
              fieldName={formatFieldName("star_to_follower_ratio")}
            >
              <div className="text-sm font-medium text-base-content">
                {ratioDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Main Tier2Info Component
 */
export function Tier2Info({ items, lightMode = false }: Tier2InfoProps) {
  return <OpenSourceContribution items={items} lightMode={lightMode} />;
}

