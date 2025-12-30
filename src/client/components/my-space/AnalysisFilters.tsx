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
  const { t } = useTranslation();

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
        <option value="all">{t("analysis.mySpace.status")}</option>
        <option value="in_progress">{t("analysis.mySpace.running")}</option>
        <option value="done">{t("analysis.mySpace.done")}</option>
        <option value="failed">{t("analysis.mySpace.failed")}</option>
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
        <option value="all">{t("analysis.mySpace.all")}</option>
      </select>

      {/* Reset Button */}
      {hasActiveFilters && (
        <button
          onClick={resetFilters}
          className="btn btn-xs btn-ghost px-1.5 min-h-0 h-7"
          title={t("analysis.mySpace.reset")}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

