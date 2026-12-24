import { useTranslation } from "react-i18next";
import type { TimeStatsCapabilityStatus } from "@/shared/types";
import {
  CAPABILITY_KEYS,
  getCapabilityBadgeClass,
  getCapabilityLabelKey,
  getCapabilityStatusIcon,
  getCapabilityStatusLabelKey,
  type CapabilityKey,
} from "./time-stats-capability-utils";

interface TimeStatsCapabilityChipsProps {
  summary: Pick<
    import("@/shared/types").TimeStatsSummary,
    "behaviorReady" | "activityReady" | "commitOutputReady" | "repos"
  >;
}

const AGGREGATE_STATUS_PRIORITY: TimeStatsCapabilityStatus[] = [
  "fetching",
  "waiting_github",
  "unavailable",
  "failed",
];

const READY_FLAG_BY_CAPABILITY: Record<
  CapabilityKey,
  "behaviorReady" | "activityReady" | "commitOutputReady"
> = {
  behavior: "behaviorReady",
  activity: "activityReady",
  commit_output: "commitOutputReady",
};

function resolveAggregateCapabilityStatus(
  key: CapabilityKey,
  summary: TimeStatsCapabilityChipsProps["summary"]
): TimeStatsCapabilityStatus {
  const statuses = summary.repos.map((repo) => repo.capabilities[key]);

  for (const status of AGGREGATE_STATUS_PRIORITY) {
    if (statuses.some((value) => value === status)) {
      return status;
    }
  }

  return summary[READY_FLAG_BY_CAPABILITY[key]] ? "ready" : "not_started";
}

export function TimeStatsCapabilityChips({
  summary,
}: TimeStatsCapabilityChipsProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2">
      {CAPABILITY_KEYS.map((key) => {
        const status = resolveAggregateCapabilityStatus(key, summary);
        const statusLabel = t(getCapabilityStatusLabelKey(status));
        const label = t(getCapabilityLabelKey(key));

        return (
          <span
            key={key}
            className={`badge badge-sm gap-1 ${getCapabilityBadgeClass(status)}`}
            title={`${label}: ${statusLabel}`}
          >
            <span aria-hidden="true">{getCapabilityStatusIcon(status)}</span>
            <span>{label}</span>
          </span>
        );
      })}
    </div>
  );
}
