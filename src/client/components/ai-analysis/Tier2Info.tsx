/**
 * Tier2Info Component
 *
 * Displays tier 2 information (default collapsed):
 * - Commit Trend Analysis (monthly_commit_stats with charts)
 */

import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { AnalysisItem } from "@/shared/types/ai/core";
import type { TimeStatsSummary } from "@/shared/types";
import { CommitsEstimateBadge } from "./CommitsEstimateBadge";
import { TimeStatsDependencyIcon } from "./TimeStatsDependencyIcon";
import { TimeStatsRequiresHint } from "./TimeStatsRequiresHint";

interface Tier2InfoProps {
  items: AnalysisItem[];
  lightMode?: boolean;
  timeStatsSummary?: TimeStatsSummary;
}

/**
 * Chart Tooltip Component
 */
function ChartTooltip({
  active,
  payload,
  label,
  labelKey,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; dataKey?: string }>;
  label?: string;
  labelKey: string;
}) {
  const { t } = useTranslation();
  if (!active || !payload?.length || !label) return null;

  const displayLabel =
    labelKey === "month" && String(label).includes("-")
      ? String(label).split("-")[1]
      : label;

  return (
    <div className="rounded-lg border border-base-300 bg-base-200 px-3 py-2 shadow">
      <div className="text-xs text-base-content/60 mb-1">{displayLabel}</div>
      {payload.map((entry, idx) => {
        const value = entry.value ?? 0;
        const name = entry.name || entry.dataKey || "";
        return (
          <div key={idx} className="text-sm font-medium">
            {name}: {value.toLocaleString()}{" "}
            {entry.dataKey === "commits"
              ? t("portrait.chart.tooltip.commits", "commits")
              : t("portrait.chart.tooltip.lines", "lines")}
          </div>
        );
      })}
    </div>
  );
}

function WeeklyCommitTrendSummary({
  items,
  lightMode,
  timeStatsSummary,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
  timeStatsSummary?: TimeStatsSummary;
}) {
  const { t } = useTranslation();
  const weeklyTrendItem = items.find(
    (item) => item.name === "weekly_commit_trend"
  );

  if (!weeklyTrendItem) {
    return null;
  }

  const isRequiresTimeStats = weeklyTrendItem.value === "requires_time_stats";
  const showCommitsEstimate =
    weeklyTrendItem.metadata?.dataSource === "commits" && !isRequiresTimeStats;

  const panelClass = lightMode
    ? "p-2 bg-base-100/60 rounded text-sm"
    : "p-2 bg-base-100 rounded text-sm";

  return (
    <div className={panelClass}>
      <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1 flex-wrap">
        <span>{t("portrait.panel.tier2.codeTrend.weeklyTrend")}:</span>
        <TimeStatsDependencyIcon timeStatsSummary={timeStatsSummary} />
        <CommitsEstimateBadge visible={showCommitsEstimate} />
      </div>
      {isRequiresTimeStats ? (
        <TimeStatsRequiresHint
          timeStatsSummary={timeStatsSummary}
          className="text-base-content/50 space-y-1"
        />
      ) : (
        <div className="text-sm font-medium text-base-content">
          {t("portrait.panel.tier2.codeTrend.weeks")}
        </div>
      )}
    </div>
  );
}

function CodeTrendAnalysis({
  items,
  lightMode,
  timeStatsSummary,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
  timeStatsSummary?: TimeStatsSummary;
}) {
  const { t } = useTranslation();

  const monthlyStatsItem = items.find(
    (item) => item.name === "monthly_commit_stats"
  );

  const monthlyData = useMemo(() => {
    if (!monthlyStatsItem || monthlyStatsItem.value === "requires_time_stats") {
      return null;
    }
    try {
      const parsed = JSON.parse(monthlyStatsItem.value);
      if (Array.isArray(parsed)) {
        return parsed.map((item: { month?: string; commits?: number }) => ({
          month: item.month || "",
          commits: item.commits || 0,
        }));
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  }, [monthlyStatsItem]);

  const isRequiresTimeStats =
    monthlyStatsItem?.value === "requires_time_stats";
  const hasChartData = !!monthlyData && monthlyData.length > 0;
  const showNoDataMessage = isRequiresTimeStats || !hasChartData;

  if (!monthlyStatsItem) {
    return null;
  }

  const noDataPanelClass = lightMode
    ? "p-2 bg-base-100/60 rounded text-sm"
    : "p-2 bg-base-100 rounded text-sm";

  return (
    <div className="space-y-4">
      {showNoDataMessage ? (
        <div className={noDataPanelClass}>
          <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1">
            <span>{t("portrait.panel.tier2.codeTrend.monthlyStats")}:</span>
            <TimeStatsDependencyIcon timeStatsSummary={timeStatsSummary} />
          </div>
          {isRequiresTimeStats ? (
            <TimeStatsRequiresHint
              timeStatsSummary={timeStatsSummary}
              className="text-base-content/50 space-y-1"
            />
          ) : (
            <div className="text-base-content/50">
              {t("portrait.chart.noData", "暂无趋势数据")}
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="text-xs text-base-content/50 mb-2 flex items-center gap-1">
            <span>{t("portrait.panel.tier2.codeTrend.monthlyStats")}</span>
            <TimeStatsDependencyIcon timeStatsSummary={timeStatsSummary} />
          </div>
          <div className="w-full h-48">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis
                  dataKey="month"
                  tickFormatter={(value) => {
                    const parts = String(value).split("-");
                    return parts.length > 1 ? parts[1] : value;
                  }}
                  fontSize={11}
                />
                <YAxis hide={true} />
                <Tooltip content={<ChartTooltip labelKey="month" />} />
                <Area
                  type="monotone"
                  dataKey="commits"
                  stroke="var(--color-success)"
                  fill="var(--color-success)"
                  fillOpacity={0.6}
                  name={t("portrait.chart.tooltip.commits", "Commits")}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

export function Tier2Info({
  items,
  lightMode = false,
  timeStatsSummary,
}: Tier2InfoProps) {
  const { t } = useTranslation();

  const trendItems = useMemo(() => {
    return items.filter(
      (item) =>
        item.name === "monthly_commit_stats" ||
        item.name === "weekly_commit_trend"
    );
  }, [items]);

  const hasTrend = trendItems.length > 0;

  if (!hasTrend) {
    return null;
  }

  return (
    <div className="space-y-2">
      <details className="collapse collapse-arrow bg-base-200 rounded-lg">
        <summary className="collapse-title text-xs text-base-content/50 min-h-0 py-2">
          {t("portrait.panel.tier2.codeTrend.title")}
        </summary>
        <div className="collapse-content">
          <div className="pt-2 space-y-4">
            <WeeklyCommitTrendSummary
              items={items}
              lightMode={lightMode}
              timeStatsSummary={timeStatsSummary}
            />
            <CodeTrendAnalysis
              items={items}
              lightMode={lightMode}
              timeStatsSummary={timeStatsSummary}
            />
          </div>
        </div>
      </details>
    </div>
  );
}
