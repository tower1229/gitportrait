import { describe, it, expect } from "vitest";
import {
  resolveCommitOutputUnavailableHintMode,
  getTimeStatsUnavailableCopy,
} from "@/lib/time-stats-analysis-hints";

describe("resolveCommitOutputUnavailableHintMode", () => {
  it("returns partial when behavior and activity are ready but commit output is not", () => {
    expect(
      resolveCommitOutputUnavailableHintMode({
        state: "partial",
        behaviorReady: true,
        activityReady: true,
        commitOutputReady: false,
      })
    ).toBe("partial");
  });

  it("returns needs_fetch when summary is undefined", () => {
    expect(resolveCommitOutputUnavailableHintMode(undefined)).toBe(
      "needs_fetch"
    );
  });
});

describe("getTimeStatsUnavailableCopy", () => {
  it("returns time stats description for partial mode", () => {
    expect(getTimeStatsUnavailableCopy("partial")).toEqual({
      headlineKey: "portrait.analyzer.timeStatsDescription",
      detailKey: null,
    });
  });
});
