import { describe, it, expect } from "vitest";
import {
  buildTimeStatsFetchMessage,
  getTimeStatsCompletionToastKey,
  resolveTimeStatsCompletionTier,
} from "@/services/github/time-stats-messages";

describe("resolveTimeStatsCompletionTier", () => {
  it("returns full_success when all capability layers are ready", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: true,
        activityReady: true,
        commitOutputReady: true,
      })
    ).toBe("full_success");
  });

  it("returns partial_waiting when commit output is not ready", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: true,
        activityReady: true,
        commitOutputReady: false,
      })
    ).toBe("partial_waiting");
  });

  it("returns partial_waiting when no behavior data is ready", () => {
    expect(
      resolveTimeStatsCompletionTier({
        behaviorReady: false,
        activityReady: false,
        commitOutputReady: false,
      })
    ).toBe("partial_waiting");
  });

  it("maps completion tiers to toast keys", () => {
    expect(
      getTimeStatsCompletionToastKey({
        behaviorReady: true,
        activityReady: true,
        commitOutputReady: false,
      })
    ).toBe("settings.data.timeStats.fetchPartialSuccess");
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
          commitOutputReady: true,
        }
      )
    ).toBe("时间统计获取成功");
  });

  it("returns partial message when aggregate is incomplete", () => {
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
          commitOutputReady: false,
        }
      )
    ).toBe("时间统计已获取，部分仓库数据仍不完整");
  });
});
