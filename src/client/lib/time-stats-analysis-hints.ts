import type { TimeStatsSummary } from "@/shared/types";

export type LinesUnavailableHintMode = "waiting_github" | "needs_fetch";

export interface TimeStatsUnavailableCopy {
  headlineKey: string;
  detailKey: string | null;
}

export function resolveLinesUnavailableHintMode(
  summary?: Pick<TimeStatsSummary, "behaviorReady" | "linesReady" | "state">
): LinesUnavailableHintMode {
  if (summary?.behaviorReady && !summary?.linesReady) {
    return "waiting_github";
  }

  return "needs_fetch";
}

export function getTimeStatsUnavailableCopy(
  mode: LinesUnavailableHintMode
): TimeStatsUnavailableCopy {
  if (mode === "waiting_github") {
    return {
      headlineKey: "portrait.analyzer.linesStatsPending",
      detailKey: "portrait.analyzer.behaviorStatsReadyHint",
    };
  }

  return {
    headlineKey: "portrait.analyzer.timeStatsDescription",
    detailKey: null,
  };
}

export function getTimeStatsTooltipCopy(
  mode: LinesUnavailableHintMode
): TimeStatsUnavailableCopy {
  if (mode === "waiting_github") {
    return getTimeStatsUnavailableCopy(mode);
  }

  return {
    headlineKey: "portrait.analyzer.timeStatsRequired",
    detailKey: "portrait.analyzer.timeStatsDescription",
  };
}
