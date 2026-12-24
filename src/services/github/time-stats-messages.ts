import type { TimeStatsFetchResult, TimeStatsSummary } from "../../shared/types";

export type TimeStatsCompletionTier = "full_success" | "partial_waiting";

type TimeStatsCompletionSummary = Pick<
  TimeStatsSummary,
  "behaviorReady" | "activityReady" | "commitOutputReady"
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
    summary.commitOutputReady
  ) {
    return "full_success";
  }

  return "partial_waiting";
}

const COMPLETION_TOAST_KEYS: Record<TimeStatsCompletionTier, string> = {
  full_success: "settings.data.timeStats.fetchSuccess",
  partial_waiting: "settings.data.timeStats.fetchPartialSuccess",
};

export function getTimeStatsCompletionToastKey(
  summary?: TimeStatsCompletionSummary
): string {
  return COMPLETION_TOAST_KEYS[resolveTimeStatsCompletionTier(summary)];
}

export function buildTimeStatsFetchMessage(
  result: TimeStatsFetchResult,
  aggregateState?: TimeStatsSummary["state"],
  summary?: TimeStatsCompletionSummary
): string {
  if (result.timeStatsFetchStatus === "completed") {
    const isComplete =
      resolveTimeStatsCompletionTier(summary) === "full_success" ||
      aggregateState === "ready";
    return isComplete
      ? "时间统计获取成功"
      : "时间统计已获取，部分仓库数据仍不完整";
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
