/**
 * Tier2Info Component
 *
 * Displays tier 2 information (default collapsed):
 * - Code Trend Analysis (monthly_code_stats with charts)
 */

import { useTranslation } from "react-i18next";
import { useMemo, useState, useEffect, useRef } from "react";
import { Info } from "lucide-react";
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
import { CommitsEstimateBadge } from "./CommitsEstimateBadge";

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

  // 如果是月份格式 "YYYY-MM"，只显示月份数字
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
            {t("portrait.chart.tooltip.lines", "lines")}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Weekly Code Trend Summary (lightweight tag when commits fallback is used)
 */
function WeeklyCodeTrendSummary({
  items,
  lightMode,
}: {
  items: AnalysisItem[];
  lightMode?: boolean;
}) {
  const { t } = useTranslation();
  const weeklyTrendItem = items.find((item) => item.name === "weekly_code_trend");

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
        <TimeStatsDependencyIcon />
        <CommitsEstimateBadge visible={showCommitsEstimate} />
      </div>
      {isRequiresTimeStats ? (
        <div className="text-base-content/50">
          {t("portrait.chart.noData", "暂无趋势数据")}
        </div>
      ) : (
        <div className="text-sm font-medium text-base-content">
          {t("portrait.panel.tier2.codeTrend.weeks")}
        </div>
      )}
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

  const monthlyStatsItem = items.find(
    (item) => item.name === "monthly_code_stats"
  );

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
            <TimeStatsDependencyIcon />
          </div>
          <div className="text-base-content/50">
            {t("portrait.chart.noData", "暂无趋势数据")}
          </div>
        </div>
      ) : (
        <div>
          <div className="text-xs text-base-content/50 mb-2 flex items-center gap-1">
            <span>{t("portrait.panel.tier2.codeTrend.monthlyStats")}</span>
            <TimeStatsDependencyIcon />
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
                  dataKey="added"
                  stroke="var(--color-success)"
                  fill="var(--color-success)"
                  fillOpacity={0.6}
                  name={t("portrait.chart.tooltip.added", "Added")}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Main Tier2Info Component
 */
export function Tier2Info({ items, lightMode = false }: Tier2InfoProps) {
  const { t } = useTranslation();

  const trendItems = useMemo(() => {
    return items.filter(
      (item) =>
        item.name === "monthly_code_stats" || item.name === "weekly_code_trend"
    );
  }, [items]);

  const hasTrend = trendItems.length > 0;

  if (!hasTrend) {
    return null;
  }

  return (
    <div className="space-y-2">
      {hasTrend && (
        <details className="collapse collapse-arrow bg-base-200 rounded-lg">
          <summary className="collapse-title text-xs text-base-content/50 min-h-0 py-2">
            {t("portrait.panel.tier2.codeTrend.title")}
          </summary>
          <div className="collapse-content">
            <div className="pt-2 space-y-4">
              <WeeklyCodeTrendSummary items={items} lightMode={lightMode} />
              <CodeTrendAnalysis items={items} lightMode={lightMode} />
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

