import { useTranslation } from "react-i18next";
import type { TimeStatsRepoSummary } from "@/shared/types";
import {
  CAPABILITY_KEYS,
  getCapabilityBadgeClass,
  getCapabilityLabelKey,
  getCapabilityStatusIcon,
  getCapabilityStatusLabelKey,
} from "./time-stats-capability-utils";

interface TimeStatsRepoCapabilityRowProps {
  repo: TimeStatsRepoSummary;
  isCurrentRepo?: boolean;
}

export function TimeStatsRepoCapabilityRow({
  repo,
  isCurrentRepo = false,
}: TimeStatsRepoCapabilityRowProps) {
  const { t } = useTranslation();

  return (
    <div
      className={`grid grid-cols-3 gap-1 mt-1 ${
        isCurrentRepo ? "rounded-md ring-1 ring-primary/30 px-1 py-0.5" : ""
      }`}
    >
      {CAPABILITY_KEYS.map((key) => {
        const status = repo.capabilities[key];
        const statusLabel = t(getCapabilityStatusLabelKey(status));
        const label = t(getCapabilityLabelKey(key));

        return (
          <div
            key={key}
            className="flex items-center gap-1 text-xs text-base-content/70 min-w-0"
            title={`${label}: ${statusLabel}`}
          >
            <span
              className={`badge badge-xs shrink-0 ${getCapabilityBadgeClass(status)} ${
                status === "fetching" ? "animate-pulse" : ""
              }`}
              aria-label={statusLabel}
            >
              {getCapabilityStatusIcon(status)}
            </span>
            <span className="truncate">{label}</span>
          </div>
        );
      })}
    </div>
  );
}
