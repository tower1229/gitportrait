/**
 * PortraitFilters Component (PRD-08)
 *
 * Filter bar for AI Portraits Manager:
 * - Status filter (All / In progress / Done / Failed)
 * - Time range filter (7d / 30d / 90d)
 */

import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import {
  usePortraitManagerStore,
  type StatusFilter,
  type TimeRangeFilter,
} from "../../stores/portrait-manager-store";

export function PortraitFilters() {
  const { t } = useTranslation();

  const {
    statusFilter,
    timeRangeFilter,
    setStatusFilter,
    setTimeRangeFilter,
    resetFilters,
  } = usePortraitManagerStore();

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
        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
        className={`select select-xs select-bordered ${controlClass}`}
      >
        <option value="all">{t("portrait.mySpace.status")}</option>
        <option value="in_progress">{t("portrait.mySpace.running")}</option>
        <option value="done">{t("portrait.mySpace.done")}</option>
        <option value="failed">{t("portrait.mySpace.failed")}</option>
      </select>

      {/* Time Range Filter */}
      <select
        value={timeRangeFilter}
        onChange={(e) => setTimeRangeFilter(e.target.value as TimeRangeFilter)}
        className={`select select-xs select-bordered ${controlClass}`}
      >
        <option value="7d">7d</option>
        <option value="30d">30d</option>
        <option value="90d">90d</option>
        <option value="all">{t("portrait.mySpace.all")}</option>
      </select>

      {/* Reset Button */}
      {hasActiveFilters && (
        <button
          onClick={resetFilters}
          className="btn btn-xs btn-ghost px-1.5 min-h-0 h-7"
          title={t("portrait.mySpace.reset")}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

