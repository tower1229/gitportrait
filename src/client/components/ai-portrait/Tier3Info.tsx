/**
 * Tier3Info Component
 *
 * Displays tier 3 information (default collapsed):
 * - Behavior Details (commit_activity_type, long_pause_gaps, language_diversity, experimental_ratio)
 */

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { getDisplayText, formatFieldName } from "@/lib/utils/analyzer-formatter";

interface Tier3InfoProps {
  items: AnalysisItem[];
  lightMode?: boolean;
}

/**
 * Tier 3 field names
 */
const TIER3_FIELDS = [
  "commit_activity_type",
  "long_pause_gaps",
  "language_diversity",
  "experimental_ratio",
];

/**
 * Behavior Details Component
 */
function BehaviorDetails({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const tier3Items = useMemo(() => {
    return items.filter((item) => TIER3_FIELDS.includes(item.name));
  }, [items]);

  if (tier3Items.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      {tier3Items.map((item) => {
        const display = getDisplayText(item, locale);
        const fieldLabel = t(`portrait.panel.tier3.fields.${item.name}`, formatFieldName(item.name));
        return (
          <div
            key={item.name}
            className={
              lightMode
                ? "p-2 bg-base-100/60 rounded text-sm"
                : "p-2 bg-base-100 rounded text-sm"
            }
          >
            <div className="text-xs text-base-content/50 mb-1">
              {fieldLabel}:
            </div>
            <div className="font-medium text-base-content">{display.display}</div>
            <div className="text-xs text-base-content/40 font-mono mt-1">
              {item.value}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Main Tier3Info Component
 */
export function Tier3Info({ items, lightMode = false }: Tier3InfoProps) {
  const { t } = useTranslation();

  const tier3Items = useMemo(() => {
    return items.filter((item) => TIER3_FIELDS.includes(item.name));
  }, [items]);

  // Don't show if no tier 3 items
  if (tier3Items.length === 0) {
    return null;
  }

  return (
    <details className="collapse collapse-arrow bg-base-200 rounded-lg">
      <summary className="collapse-title text-xs text-base-content/50 min-h-0 py-2">
        {t("portrait.panel.tier3.title")}
      </summary>
      <div className="collapse-content">
        <div className="pt-2">
          <BehaviorDetails items={items} lightMode={lightMode} />
        </div>
      </div>
    </details>
  );
}

