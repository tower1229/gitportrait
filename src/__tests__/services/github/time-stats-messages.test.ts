import { describe, it, expect } from "vitest";
import {
  buildTimeStatsFetchMessage,
  getTimeStatsCompletionToastKey,
  needsContinueLinesFetch,
  resolveTimeStatsCompletionTier,
} from "@/services/github/time-stats-messages";

describe("resolveTimeStatsCompletionTier", () => {
  it("returns full_success when all capability layers are ready", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: true,
        activityReady: true,
        linesReady: true,
      })
    ).toBe("full_success");
  });

  it("returns behavior_ready when behavior is ready but lines are not", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: true,
        activityReady: false,
        linesReady: false,
      })
    ).toBe("behavior_ready");
  });

  it("returns partial_waiting when no behavior data is ready", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: false,
        activityReady: false,
        linesReady: false,
      })
    ).toBe("partial_waiting");
  });

  it("maps completion tiers to toast keys", () => {
    expect(
      getTimeStatsCompletionToastKey({
        behaviorReady: true,
        activityReady: false,
        linesReady: false,
      })
    ).toBe("settings.data.timeStats.fetchBehaviorReady");
  });

  it("detects continue-lines fetch state", () => {
    expect(
      needsContinueLinesFetch({
        behaviorReady: true,
        activityReady: false,
        linesReady: false,
      })
    ).toBe(true);
    expect(
      needsContinueLinesFetch({
        behaviorReady: true,
        activityReady: true,
        linesReady: true,
      })
    ).toBe(false);
  });
});

describe("buildTimeStatsFetchMessage", () => {
  it("returns success message when all capabilities are ready", () => {
    expect(
      buildTimeStatsFetchMessage(
        {
          actionTaken: "new",
          timeStatsFetchStatus: "completed",
        },
        "ready",
        {
          behaviorReady: true,
          activityReady: true,
          linesReady: true,
        }
      )
    ).toBe("时间统计获取成功");
  });

  it("returns behavior-ready message when lines are still pending", () => {
    expect(
      buildTimeStatsFetchMessage(
        {
          actionTaken: "new",
          timeStatsFetchStatus: "completed",
        },
        "partial",
        {
          behaviorReady: true,
          activityReady: false,
          linesReady: false,
        }
      )
    ).toBe("活跃时段与提交活动已可用；部分仓库代码行数仍在等待 GitHub 计算");
  });

  it("returns partial message when aggregate is partial without behavior-ready tier", () => {
    expect(
      buildTimeStatsFetchMessage(
        {
          actionTaken: "new",
          timeStatsFetchStatus: "completed",
        },
        "partial",
        {
          behaviorReady: false,
          activityReady: true,
          linesReady: false,
        }
      )
    ).toBe("时间统计已获取，部分仓库代码行数不可用或仍在计算");
  });
});
