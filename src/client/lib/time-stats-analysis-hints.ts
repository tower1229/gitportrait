import type { TimeStatsSummary } from "@/shared/types";

export type CommitOutputUnavailableHintMode = "needs_fetch" | "partial";

export interface TimeStatsUnavailableCopy {
  headlineKey: string;
  detailKey: string | null;
}

export function resolveCommitOutputUnavailableHintMode(
  summary?: Pick<
    TimeStatsSummary,
    "behaviorReady" | "activityReady" | "commitOutputReady" | "state"
  >
): CommitOutputUnavailableHintMode {
  if (
    summary?.state === "partial" &&
    summary.behaviorReady &&
    summary.activityReady &&
    !summary.commitOutputReady
  ) {
    return "partial";
  }

  return "needs_fetch";
}

const TIME_STATS_DESCRIPTION_COPY: TimeStatsUnavailableCopy = {
  headlineKey: "portrait.analyzer.timeStatsDescription",
  detailKey: null,
};

export function getTimeStatsUnavailableCopy(
  _mode: CommitOutputUnavailableHintMode
): TimeStatsUnavailableCopy {
  return TIME_STATS_DESCRIPTION_COPY;
}

export function getTimeStatsTooltipCopy(
  mode: CommitOutputUnavailableHintMode
): TimeStatsUnavailableCopy {
  if (mode === "partial") {
    return getTimeStatsUnavailableCopy(mode);
  }

  return {
    headlineKey: "portrait.analyzer.timeStatsRequired",
    detailKey: "portrait.analyzer.timeStatsDescription",
  };
}

/** @deprecated Use resolveCommitOutputUnavailableHintMode */
export function resolveLinesUnavailableHintMode(
  summary?: Pick<
    TimeStatsSummary,
    "behaviorReady" | "activityReady" | "commitOutputReady" | "state"
  >
): CommitOutputUnavailableHintMode {
  return resolveCommitOutputUnavailableHintMode(summary);
}

/** @deprecated Renamed to CommitOutputUnavailableHintMode */
export type LinesUnavailableHintMode = CommitOutputUnavailableHintMode;
