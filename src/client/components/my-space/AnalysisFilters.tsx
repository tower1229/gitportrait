/**
 * AnalysisFilters Component
 *
 * Filter bar for AI Analysis Manager:
 * - Status filter (All / In progress / Done / Failed)
 * - Time range filter (7d / 30d / 90d)
 */

import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import {
  useAnalysisManagerStore,
  type AnalysisStatusFilter,
  type AnalysisTimeRangeFilter,
} from "../../stores/analysis-manager-store";

export function AnalysisFilters() {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  const {
    statusFilter,
    timeRangeFilter,
    setStatusFilter,
    setTimeRangeFilter,
    resetFilters,
  } = useAnalysisManagerStore();

  const hasActiveFilters =
    statusFilter !== "all" ||
    timeRangeFilter !== "7d";

  // Unified width for all filter controls
  const controlClass = "min-h-0 h-7 w-20";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Status Filter */}
      <select
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value as AnalysisStatusFilter)}
        className={`select select-xs select-bordered ${controlClass}`}
      >
        <option value="all">{isZh ? "状态" : "Status"}</option>
        <option value="in_progress">{isZh ? "进行中" : "Running"}</option>
        <option value="done">{isZh ? "完成" : "Done"}</option>
        <option value="failed">{isZh ? "失败" : "Failed"}</option>
      </select>

      {/* Time Range Filter */}
      <select
        value={timeRangeFilter}
        onChange={(e) => setTimeRangeFilter(e.target.value as AnalysisTimeRangeFilter)}
        className={`select select-xs select-bordered ${controlClass}`}
      >
        <option value="7d">7d</option>
        <option value="30d">30d</option>
        <option value="90d">90d</option>
        <option value="all">{isZh ? "全部" : "All"}</option>
      </select>

      {/* Reset Button */}
      {hasActiveFilters && (
        <button
          onClick={resetFilters}
          className="btn btn-xs btn-ghost px-1.5 min-h-0 h-7"
          title={isZh ? "重置" : "Reset"}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

