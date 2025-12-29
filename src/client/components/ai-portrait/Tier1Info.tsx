/**
 * Tier1Info Component
 *
 * Displays tier 1 information (default expanded):
 * - Development Activity (commit_density + commit_consistency)
 * - Time Habits (active_hours + weekend_dev)
 * - Project Direction (project_type + tech_stack_list)
 */

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { getDisplayText } from "@/lib/utils/analyzer-formatter";
import { ValueTooltip } from "./ValueTooltip";
import { formatFieldName } from "@/lib/utils/analyzer-formatter";

interface Tier1InfoProps {
  items: AnalysisItem[];
  lightMode?: boolean;
}

/**
 * Development Activity Component
 */
function DevelopmentActivity({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const densityItem = items.find((item) => item.name === "commit_density");
  const consistencyItem = items.find(
    (item) => item.name === "commit_consistency"
  );

  const densityDisplay = useMemo(() => {
    if (!densityItem) return null;
    return getDisplayText(densityItem, locale);
  }, [densityItem, locale]);

  const consistencyDisplay = useMemo(() => {
    if (!consistencyItem) return null;
    return getDisplayText(consistencyItem, locale);
  }, [consistencyItem, locale]);

  // If both are missing, show no data
  if (!densityItem && !consistencyItem) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier1.developmentActivity.title")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.noData")}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        lightMode
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
          : "p-3 bg-base-100 rounded-lg border border-base-300"
      }
    >
      <div className="text-xs text-base-content/50 mb-2">
        {t("portrait.panel.tier1.developmentActivity.title")}
      </div>
      <div className="space-y-1">
        {densityDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.developmentActivity.frequency.label")}:
            </div>
            <ValueTooltip
              rawValue={densityDisplay.raw}
              fieldName={formatFieldName("commit_density")}
            >
              <div className="text-sm font-medium text-base-content">
                {densityDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
        {consistencyDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.developmentActivity.stability.label")}:
            </div>
            <ValueTooltip
              rawValue={consistencyDisplay.raw}
              fieldName={formatFieldName("commit_consistency")}
            >
              <div className="text-sm font-medium text-base-content">
                {consistencyDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Time Habits Component
 */
function TimeHabits({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const activeHoursItem = items.find((item) => item.name === "active_hours");
  const weekendDevItem = items.find((item) => item.name === "weekend_dev");

  const activeHoursDisplay = useMemo(() => {
    if (!activeHoursItem) return null;
    return getDisplayText(activeHoursItem, locale);
  }, [activeHoursItem, locale]);

  const weekendDevDisplay = useMemo(() => {
    if (!weekendDevItem) return null;
    return getDisplayText(weekendDevItem, locale);
  }, [weekendDevItem, locale]);

  // If both are missing, show no data
  if (!activeHoursItem && !weekendDevItem) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier1.timeHabits.title")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.noData")}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        lightMode
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
          : "p-3 bg-base-100 rounded-lg border border-base-300"
      }
    >
      <div className="text-xs text-base-content/50 mb-2">
        {t("portrait.panel.tier1.timeHabits.title")}
      </div>
      <div className="space-y-1">
        {activeHoursDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.timeHabits.activePeriod.label")}:
            </div>
            <ValueTooltip
              rawValue={activeHoursDisplay.raw}
              fieldName={formatFieldName("active_hours")}
            >
              <div className="text-sm font-medium text-base-content">
                {activeHoursDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
        {weekendDevDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.timeHabits.commitment.label")}:
            </div>
            <ValueTooltip
              rawValue={weekendDevDisplay.raw}
              fieldName={formatFieldName("weekend_dev")}
            >
              <div className="text-sm font-medium text-base-content">
                {weekendDevDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Project Direction Component
 */
function ProjectDirection({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const projectTypeItem = items.find((item) => item.name === "project_type");
  const techStackItem = items.find((item) => item.name === "tech_stack_list");

  const projectTypeDisplay = useMemo(() => {
    if (!projectTypeItem) return null;
    return getDisplayText(projectTypeItem, locale);
  }, [projectTypeItem, locale]);

  const techStackDisplay = useMemo(() => {
    if (!techStackItem) return null;
    return getDisplayText(techStackItem, locale);
  }, [techStackItem, locale]);

  // If both are missing, show no data
  if (!projectTypeItem && !techStackItem) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier1.projectDirection.title")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.noData")}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        lightMode
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
          : "p-3 bg-base-100 rounded-lg border border-base-300"
      }
    >
      <div className="text-xs text-base-content/50 mb-2">
        {t("portrait.panel.tier1.projectDirection.title")}
      </div>
      <div className="space-y-1">
        {projectTypeDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.projectDirection.projectFocus.label")}:
            </div>
            <ValueTooltip
              rawValue={projectTypeDisplay.raw}
              fieldName={formatFieldName("project_type")}
            >
              <div className="text-sm font-medium text-base-content">
                {projectTypeDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
        {techStackDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.panel.tier1.projectDirection.techFocus.label")}:
            </div>
            <ValueTooltip
              rawValue={techStackDisplay.raw}
              fieldName={formatFieldName("tech_stack_list")}
            >
              <div className="text-sm font-medium text-base-content">
                {techStackDisplay.display}
              </div>
            </ValueTooltip>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Open Source & Influence Component (moved to Tier1 for better layout)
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
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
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
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
          : "p-3 bg-base-100 rounded-lg border border-base-300"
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
 * Main Tier1Info Component
 */
export function Tier1Info({ items, lightMode = false }: Tier1InfoProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <DevelopmentActivity items={items} lightMode={lightMode} />
      <TimeHabits items={items} lightMode={lightMode} />
      <ProjectDirection items={items} lightMode={lightMode} />
      <OpenSourceContribution items={items} lightMode={lightMode} />
    </div>
  );
}

