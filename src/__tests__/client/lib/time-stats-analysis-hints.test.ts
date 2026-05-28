import { describe, it, expect } from "vitest";
import { resolveLinesUnavailableHintMode, getTimeStatsUnavailableCopy } from "@/lib/time-stats-analysis-hints";

describe("resolveLinesUnavailableHintMode", () => {
  it("returns waiting_github when behavior is ready but lines are not", () => {
    expect(
      resolveLinesUnavailableHintMode({
        state: "partial",
        behaviorReady: true,
        activityReady: false,
        linesReady: false,
      })
    ).toBe("waiting_github");
  });

  it("returns needs_fetch when behavior is not ready", () => {
    expect(
      resolveLinesUnavailableHintMode({
        state: "none",
        behaviorReady: false,
        activityReady: false,
        linesReady: false,
      })
    ).toBe("needs_fetch");
  });

  it("returns needs_fetch when summary is missing", () => {
    expect(resolveLinesUnavailableHintMode(undefined)).toBe("needs_fetch");
  });

  it("maps waiting_github mode to partial-ready copy keys", () => {
    expect(getTimeStatsUnavailableCopy("waiting_github")).toEqual({
      headlineKey: "portrait.analyzer.linesStatsPending",
      detailKey: "portrait.analyzer.behaviorStatsReadyHint",
    });
  });
});
