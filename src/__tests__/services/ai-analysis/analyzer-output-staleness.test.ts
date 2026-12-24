import { describe, it, expect } from "vitest";
import { isAnalyzerOutputStale } from "@/services/ai-analysis/analyzer-output-staleness";
import type { AnalysisItem } from "@/shared/types";

function item(name: string): AnalysisItem {
  return {
    name,
    value: "{}",
    source: "algorithm",
    usedLLM: false,
  };
}

describe("isAnalyzerOutputStale", () => {
  it("returns true when items are missing", () => {
    expect(isAnalyzerOutputStale(undefined)).toBe(true);
    expect(isAnalyzerOutputStale([])).toBe(true);
  });

  it("returns true when required commit analyzers are missing", () => {
    expect(
      isAnalyzerOutputStale([
        item("total_commit_output"),
        item("weekly_commit_trend"),
      ])
    ).toBe(true);
  });

  it("returns true when legacy line analyzers are present", () => {
    expect(
      isAnalyzerOutputStale([
        item("total_commit_output"),
        item("weekly_commit_trend"),
        item("monthly_commit_stats"),
        item("total_lines_of_code"),
      ])
    ).toBe(true);
  });

  it("returns false when only new commit analyzers are present", () => {
    expect(
      isAnalyzerOutputStale([
        item("total_commit_output"),
        item("weekly_commit_trend"),
        item("monthly_commit_stats"),
        item("busiest_day"),
      ])
    ).toBe(false);
  });
});
