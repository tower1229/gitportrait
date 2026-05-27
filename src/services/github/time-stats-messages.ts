import type { TimeStatsFetchResult, TimeStatsSummary } from "../../shared/types";

export function buildTimeStatsFetchMessage(
  result: TimeStatsFetchResult,
  aggregateState?: TimeStatsSummary["state"]
): string {
  if (result.timeStatsFetchStatus === "completed") {
    if (aggregateState === "ready") {
      return "时间统计获取成功";
    }

    if (aggregateState === "partial") {
      return "时间统计已获取，部分仓库仍在等待 GitHub 统计完成";
    }

    return "时间统计获取完成";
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
