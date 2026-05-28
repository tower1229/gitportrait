import type { TimeStatsFetchResult, TimeStatsSummary } from "../../shared/types";

export type TimeStatsCompletionTier =
  | "full_success"
  | "behavior_ready"
  | "partial_waiting";

type TimeStatsCompletionSummary = Pick<
  TimeStatsSummary,
  "behaviorReady" | "activityReady" | "linesReady"
>;

export function resolveTimeStatsCompletionTier(
  summary?: TimeStatsCompletionSummary
): TimeStatsCompletionTier {
  if (!summary) {
    return "partial_waiting";
  }

  if (
    summary.behaviorReady &&
    summary.activityReady &&
    summary.linesReady
  ) {
    return "full_success";
  }

  if (summary.behaviorReady && !summary.linesReady) {
    return "behavior_ready";
  }

  return "partial_waiting";
}

const COMPLETION_TOAST_KEYS: Record<TimeStatsCompletionTier, string> = {
  full_success: "settings.data.timeStats.fetchSuccess",
  behavior_ready: "settings.data.timeStats.fetchBehaviorReady",
  partial_waiting: "settings.data.timeStats.fetchPartialSuccess",
};

export function getTimeStatsCompletionToastKey(
  summary?: TimeStatsCompletionSummary
): string {
  return COMPLETION_TOAST_KEYS[resolveTimeStatsCompletionTier(summary)];
}

export function needsContinueLinesFetch(
  summary?: TimeStatsCompletionSummary
): boolean {
  return summary?.behaviorReady === true && summary?.linesReady !== true;
}

export function buildTimeStatsFetchMessage(
  result: TimeStatsFetchResult,
  aggregateState?: TimeStatsSummary["state"],
  summary?: TimeStatsCompletionSummary
): string {
  if (result.timeStatsFetchStatus === "completed") {
    const tier = resolveTimeStatsCompletionTier(summary);

    if (tier === "full_success" || aggregateState === "ready") {
      return "时间统计获取成功";
    }

    if (tier === "behavior_ready") {
      return "活跃时段与提交活动已可用；部分仓库代码行数仍在等待 GitHub 计算";
    }

    return "时间统计已获取，部分仓库代码行数不可用或仍在计算";
  }

  if (result.actionTaken === "skipped" || result.actionTaken === "already_done") {
    return "数据较新，已跳过更新";
  }

  if (result.actionTaken === "in_progress") {
    return "时间统计正在获取中";
  }

  if (result.actionTaken === "continued") {
    return "继续获取时间统计";
  }

  return "已开始获取时间统计";
}
