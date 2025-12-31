/**
 * Tier1Info Component
 *
 * Displays tier 1 information (default expanded):
 * - Development Activity (commit_density + commit_consistency)
 * - Time Habits (active_hours + weekend_dev)
 * - Project Direction (project_type + tech_stack_list)
 */

import { useTranslation } from "react-i18next";
import { useMemo, useState, useEffect, useRef } from "react";
import { Info } from "lucide-react";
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
  const maxConsecutiveDaysItem = items.find(
    (item) => item.name === "max_consecutive_days"
  );

  const densityDisplay = useMemo(() => {
    if (!densityItem) return null;
    return getDisplayText(densityItem, locale);
  }, [densityItem, locale]);

  const consistencyDisplay = useMemo(() => {
    if (!consistencyItem) return null;
    return getDisplayText(consistencyItem, locale);
  }, [consistencyItem, locale]);

  const maxConsecutiveDaysDisplay = useMemo(() => {
    if (!maxConsecutiveDaysItem) return null;
    return getDisplayText(maxConsecutiveDaysItem, locale);
  }, [maxConsecutiveDaysItem, locale]);

  // If all are missing, show no data
  if (
    !densityItem &&
    !consistencyItem &&
    !maxConsecutiveDaysItem
  ) {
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
        {maxConsecutiveDaysDisplay && (
          <div>
            <div className="text-xs text-base-content/50">
              {t("portrait.analyzer.maxConsecutiveDays", "Max Consecutive Days")}:
            </div>
            <ValueTooltip
              rawValue={maxConsecutiveDaysDisplay.raw}
              fieldName={formatFieldName("max_consecutive_days")}
            >
              <div className="text-sm font-medium text-base-content">
                {maxConsecutiveDaysDisplay.display}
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
  const busiestDayItem = items.find((item) => item.name === "busiest_day");

  const activeHoursDisplay = useMemo(() => {
    if (!activeHoursItem) return null;
    return getDisplayText(activeHoursItem, locale);
  }, [activeHoursItem, locale]);

  const weekendDevDisplay = useMemo(() => {
    if (!weekendDevItem) return null;
    return getDisplayText(weekendDevItem, locale);
  }, [weekendDevItem, locale]);

  const busiestDayDisplay = useMemo(() => {
    if (!busiestDayItem) return null;
    return getDisplayText(busiestDayItem, locale);
  }, [busiestDayItem, locale]);

  const hasTimeStatsItems = busiestDayItem;

  // If all are missing, show no data
  if (
    !activeHoursItem &&
    !weekendDevItem &&
    !busiestDayItem
  ) {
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
      <div className="text-xs text-base-content/50 mb-2 flex items-center gap-1">
        <span>{t("portrait.panel.tier1.timeHabits.title")}</span>
        {hasTimeStatsItems && <TimeStatsDependencyIcon />}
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
        {busiestDayDisplay && (
          <div>
            <div className="text-xs text-base-content/50 flex items-center gap-1">
              <span>{t("portrait.analyzer.busiestDay", "Busiest Day")}:</span>
              <TimeStatsDependencyIcon />
            </div>
            <ValueTooltip
              rawValue={busiestDayDisplay.raw}
              fieldName={formatFieldName("busiest_day")}
            >
              <div className="text-sm font-medium text-base-content">
                {busiestDayDisplay.display}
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
 * Total Lines Of Code Component
 */
function TotalLinesOfCode({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const totalLinesItem = items.find(
    (item) => item.name === "total_lines_of_code"
  );

  // Parse total_lines_of_code for detailed display
  let codeStats: { added: number; deleted: number; net: number } | null = null;
  if (totalLinesItem && totalLinesItem.value !== "requires_time_stats") {
    try {
      const parsed = JSON.parse(totalLinesItem.value);
      if (typeof parsed === "object" && parsed !== null) {
        codeStats = {
          added: parsed.added || 0,
          deleted: parsed.deleted || 0,
          net: parsed.net || 0,
        };
      }
    } catch {
      // Ignore parse errors
    }
  }

  // If missing, show no data
  if (!totalLinesItem) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier1.totalLinesOfCode.title", "Total Lines Of Code")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.noData")}
        </div>
      </div>
    );
  }

  const isRequiresTimeStats = totalLinesItem.value === "requires_time_stats";

  return (
    <div
      className={
        lightMode
          ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
          : "p-3 bg-base-100 rounded-lg border border-base-300"
      }
    >
      <div className="text-xs text-base-content/50 mb-2 flex items-center gap-1">
        <span>{t("portrait.panel.tier1.totalLinesOfCode.title", "Total Lines Of Code")}</span>
        <TimeStatsDependencyIcon />
      </div>
      <div className="space-y-1">
        {isRequiresTimeStats ? (
          <div className="text-sm text-base-content/50">
            {t("portrait.analyzer.timeStatsDescription", "需要时间数据")}
          </div>
        ) : codeStats ? (
          <>
            <div className="text-sm">
              <span className="text-base-content/70">
                {t("portrait.panel.tier2.codeDetails.added")}:
              </span>{" "}
              <span className="font-medium text-base-content">
                {codeStats.added.toLocaleString()}
              </span>
            </div>
            <div className="text-sm">
              <span className="text-base-content/70">
                {t("portrait.panel.tier2.codeDetails.deleted")}:
              </span>{" "}
              <span className="font-medium text-base-content">
                {codeStats.deleted.toLocaleString()}
              </span>
            </div>
            <div className="text-sm">
              <span className="text-base-content/70">
                {t("portrait.panel.tier2.codeDetails.net")}:
              </span>{" "}
              <span className="font-medium text-base-content">
                {codeStats.net.toLocaleString()}
              </span>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Repository Contribution Overview Component
 */
function RepositoryContributionOverview({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const topRepositoriesItem = items.find(
    (item) => item.name === "top_repositories"
  );

  // Parse top_repositories data to get top 3 repositories
  const topRepositories = useMemo(() => {
    if (!topRepositoriesItem) return null;
    try {
      const parsed = JSON.parse(topRepositoriesItem.value);
      if (Array.isArray(parsed)) {
        // Take first 3 repositories
        return parsed.slice(0, 3);
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  }, [topRepositoriesItem]);

  // If missing, show no data
  if (!topRepositoriesItem || !topRepositories || topRepositories.length === 0) {
    return (
      <div
        className={
          lightMode
            ? "p-3 bg-base-100/60 rounded-lg border border-base-300"
            : "p-3 bg-base-100 rounded-lg border border-base-300"
        }
      >
        <div className="text-xs text-base-content/50 mb-1">
          {t("portrait.panel.tier1.repoContribution.title")}
        </div>
        <div className="text-sm text-base-content/50">
          {t("portrait.panel.tier1.repoContribution.noData")}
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
        {t("portrait.panel.tier1.repoContribution.title")}
      </div>
      <div className="space-y-1">
        {topRepositories.map((repo: { repository: string; commits: number }, index: number) => (
          <div key={repo.repository || index}>
            <div className="text-xs text-base-content/50">
              {index === 0
                ? t("portrait.panel.tier1.repoContribution.topRepo") + ":"
                : `${index + 1}.`}
            </div>
            <ValueTooltip
              rawValue={topRepositoriesItem.value}
              fieldName={formatFieldName("top_repositories")}
            >
              <div className="text-sm font-medium text-base-content">
                {repo.repository} ({repo.commits}{" "}
                {locale.startsWith("zh") ? "次提交" : "commits"})
              </div>
            </ValueTooltip>
          </div>
        ))}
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
 * Time Stats Dependency Icon with Tooltip Component
 */
function TimeStatsDependencyIcon() {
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
        aria-label={t("portrait.analyzer.timeStatsAriaLabel", "Time data required")}
      >
        <Info className="h-3 w-3 text-base-content/50 hover:text-base-content/70 transition-colors" />
      </button>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max max-w-xs"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-3">
            <div className="max-w-xs text-sm">
              <p className="font-medium mb-1">
                {t("portrait.analyzer.timeStatsRequired", "Time Data Required")}
              </p>
              <p className="text-xs text-base-content/70">
                {t(
                  "portrait.analyzer.timeStatsDescription",
                  "This analysis item depends on optional time statistics data. Please manually fetch time statistics data in Settings to improve analysis accuracy."
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Main Tier1Info Component
 */
export function Tier1Info({ items, lightMode = false }: Tier1InfoProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      <DevelopmentActivity items={items} lightMode={lightMode} />
      <TimeHabits items={items} lightMode={lightMode} />
      <ProjectDirection items={items} lightMode={lightMode} />
      <OpenSourceContribution items={items} lightMode={lightMode} />
      <TotalLinesOfCode items={items} lightMode={lightMode} />
      <RepositoryContributionOverview items={items} lightMode={lightMode} />
    </div>
  );
}

