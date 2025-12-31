/**
 * Tier2Info Component
 *
 * Displays tier 2 information (default collapsed):
 * - Code Output Details (total_lines_of_code + longest_break)
 * - Code Trend Analysis (weekly_code_trend + monthly_code_stats with charts)
 */

import { useTranslation } from "react-i18next";
import { useMemo, useState, useEffect, useRef } from "react";
import { Info } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import type { AnalysisItem } from "@/shared/types/ai/core";
import { getDisplayText, formatFieldName } from "@/lib/utils/analyzer-formatter";
import { ValueTooltip } from "./ValueTooltip";

interface Tier2InfoProps {
  items: AnalysisItem[];
  lightMode?: boolean;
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
 * Code Output Details Component
 */
function CodeOutputDetails({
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
  const longestBreakItem = items.find(
    (item) => item.name === "longest_break"
  );

  const totalLinesDisplay = useMemo(() => {
    if (!totalLinesItem) return null;
    return getDisplayText(totalLinesItem, locale, "detail");
  }, [totalLinesItem, locale]);

  const longestBreakDisplay = useMemo(() => {
    if (!longestBreakItem) return null;
    return getDisplayText(longestBreakItem, locale);
  }, [longestBreakItem, locale]);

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

  const hasData = totalLinesItem || longestBreakItem;
  if (!hasData) {
    return null;
  }

  const isRequiresTimeStats =
    totalLinesItem?.value === "requires_time_stats";

  return (
    <div className="space-y-2">
      {isRequiresTimeStats ? (
        <div
          className={
            lightMode
              ? "p-2 bg-base-100/60 rounded text-sm"
              : "p-2 bg-base-100 rounded text-sm"
          }
        >
          <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1">
            <span>{formatFieldName("total_lines_of_code")}:</span>
            <TimeStatsDependencyIcon />
          </div>
          <div className="text-base-content/50">
            {t("portrait.analyzer.timeStatsDescription", "需要时间数据")}
          </div>
        </div>
      ) : codeStats ? (
        <div
          className={
            lightMode
              ? "p-2 bg-base-100/60 rounded text-sm"
              : "p-2 bg-base-100 rounded text-sm"
          }
        >
          <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1">
            <span>{formatFieldName("total_lines_of_code")}:</span>
            <TimeStatsDependencyIcon />
          </div>
          <div className="space-y-1">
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
          </div>
        </div>
      ) : totalLinesDisplay ? (
        <div
          className={
            lightMode
              ? "p-2 bg-base-100/60 rounded text-sm"
              : "p-2 bg-base-100 rounded text-sm"
          }
        >
          <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1">
            <span>{formatFieldName("total_lines_of_code")}:</span>
            <TimeStatsDependencyIcon />
          </div>
          <ValueTooltip
            rawValue={totalLinesDisplay.raw}
            fieldName={formatFieldName("total_lines_of_code")}
          >
            <div className="font-medium text-base-content">
              {totalLinesDisplay.display}
            </div>
          </ValueTooltip>
        </div>
      ) : null}

      {longestBreakDisplay && (
        <div
          className={
            lightMode
              ? "p-2 bg-base-100/60 rounded text-sm"
              : "p-2 bg-base-100 rounded text-sm"
          }
        >
          <div className="text-xs text-base-content/50 mb-1">
            {t("portrait.panel.tier2.codeDetails.longestBreak")}:
          </div>
          <ValueTooltip
            rawValue={longestBreakDisplay.raw}
            fieldName={formatFieldName("longest_break")}
          >
            <div className="font-medium text-base-content">
              {longestBreakDisplay.display}
            </div>
          </ValueTooltip>
        </div>
      )}
    </div>
  );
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

  return (
    <div className="rounded-lg border border-base-300 bg-base-200 px-3 py-2 shadow">
      <div className="text-xs text-base-content/60 mb-1">{label}</div>
      {payload.map((entry, idx) => {
        const value = entry.value ?? 0;
        const name = entry.name || entry.dataKey || "";
        return (
          <div key={idx} className="text-sm font-medium">
            {name}: {value.toLocaleString()}{" "}
            {t("portrait.chart.tooltip.lines", "lines")}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Code Trend Analysis Component
 */
function CodeTrendAnalysis({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const weeklyTrendItem = items.find(
    (item) => item.name === "weekly_code_trend"
  );
  const monthlyStatsItem = items.find(
    (item) => item.name === "monthly_code_stats"
  );

  // Parse weekly_code_trend data
  const weeklyData = useMemo(() => {
    if (!weeklyTrendItem || weeklyTrendItem.value === "requires_time_stats") {
      return null;
    }
    try {
      const parsed = JSON.parse(weeklyTrendItem.value);
      if (Array.isArray(parsed)) {
        return parsed.map((item: any) => {
          const added = item.added || 0;
          const deleted = item.deleted || 0;
          const net = added - deleted;
          // 后端返回的是 week 字段（YYYY-MM-DD 格式），不是 week_start
          const weekDate = item.week || item.week_start;
          return {
            week: weekDate
              ? new Date(weekDate).toLocaleDateString(locale, {
                  month: "short",
                  day: "numeric",
                })
              : "",
            net: net,
            added: added,
            deleted: deleted,
          };
        });
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  }, [weeklyTrendItem, locale]);

  // Parse monthly_code_stats data
  const monthlyData = useMemo(() => {
    if (!monthlyStatsItem || monthlyStatsItem.value === "requires_time_stats") {
      return null;
    }
    try {
      const parsed = JSON.parse(monthlyStatsItem.value);
      if (Array.isArray(parsed)) {
        return parsed.map((item: any) => ({
          month: item.month || "",
          net: item.net || 0,
          added: item.added || 0,
          deleted: item.deleted || 0,
        }));
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  }, [monthlyStatsItem]);

  const hasData = weeklyData || monthlyData;
  const isRequiresTimeStats =
    weeklyTrendItem?.value === "requires_time_stats" ||
    monthlyStatsItem?.value === "requires_time_stats";

  if (!hasData && !isRequiresTimeStats) {
    return null;
  }

  return (
    <div className="space-y-4">
      {isRequiresTimeStats ? (
        <div
          className={
            lightMode
              ? "p-2 bg-base-100/60 rounded text-sm"
              : "p-2 bg-base-100 rounded text-sm"
          }
        >
          <div className="text-xs text-base-content/50 mb-1 flex items-center gap-1">
            <span>{t("portrait.panel.tier2.codeTrend.title")}:</span>
            <TimeStatsDependencyIcon />
          </div>
          <div className="text-base-content/50">
            {t("portrait.chart.noData", "暂无趋势数据")}
          </div>
        </div>
      ) : (
        <>
          {weeklyData && weeklyData.length > 0 && (
            <div>
              <div className="text-xs text-base-content/50 mb-2">
                {t("portrait.panel.tier2.codeTrend.weeklyTrend")}
              </div>
              <div className="w-full h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={weeklyData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis
                      dataKey="week"
                      tickFormatter={(value) => value}
                      minTickGap={20}
                      fontSize={11}
                    />
                    <YAxis fontSize={11} width={40} />
                    <Tooltip
                      content={
                        <ChartTooltip labelKey="week" />
                      }
                    />
                    <Line
                      type="monotone"
                      dataKey="net"
                      stroke="var(--color-primary)"
                      strokeWidth={2}
                      dot={false}
                      name={t("portrait.chart.tooltip.net", "Net")}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {monthlyData && monthlyData.length > 0 && (
            <div>
              <div className="text-xs text-base-content/50 mb-2">
                {t("portrait.panel.tier2.codeTrend.monthlyStats")}
              </div>
              <div className="w-full h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={monthlyData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis
                      dataKey="month"
                      tickFormatter={(value) => value}
                      fontSize={11}
                    />
                    <YAxis fontSize={11} width={40} />
                    <Tooltip
                      content={
                        <ChartTooltip labelKey="month" />
                      }
                    />
                    <Legend />
                    <Bar
                      dataKey="added"
                      fill="var(--color-success)"
                      name={t("portrait.chart.tooltip.added", "Added")}
                    />
                    <Bar
                      dataKey="deleted"
                      fill="var(--color-error)"
                      name={t("portrait.chart.tooltip.deleted", "Deleted")}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Main Tier2Info Component
 */
export function Tier2Info({ items, lightMode = false }: Tier2InfoProps) {
  const { t } = useTranslation();

  const codeDetailsItems = useMemo(() => {
    return items.filter(
      (item) =>
        item.name === "total_lines_of_code" || item.name === "longest_break"
    );
  }, [items]);

  const trendItems = useMemo(() => {
    return items.filter(
      (item) =>
        item.name === "weekly_code_trend" ||
        item.name === "monthly_code_stats"
    );
  }, [items]);

  const hasCodeDetails = codeDetailsItems.length > 0;
  const hasTrend = trendItems.length > 0;

  if (!hasCodeDetails && !hasTrend) {
    return null;
  }

  return (
    <div className="space-y-2">
      {hasCodeDetails && (
        <details className="collapse collapse-arrow bg-base-200 rounded-lg">
          <summary className="collapse-title text-xs text-base-content/50 min-h-0 py-2">
            {t("portrait.panel.tier2.codeDetails.title")}
          </summary>
          <div className="collapse-content">
            <div className="pt-2">
              <CodeOutputDetails items={items} lightMode={lightMode} />
            </div>
          </div>
        </details>
      )}

      {hasTrend && (
        <details className="collapse collapse-arrow bg-base-200 rounded-lg">
          <summary className="collapse-title text-xs text-base-content/50 min-h-0 py-2 flex items-center gap-1">
            <span>{t("portrait.panel.tier2.codeTrend.title")}</span>
            <TimeStatsDependencyIcon />
          </summary>
          <div className="collapse-content">
            <div className="pt-2">
              <CodeTrendAnalysis items={items} lightMode={lightMode} />
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

