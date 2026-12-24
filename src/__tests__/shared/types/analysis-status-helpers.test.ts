/**
 * Analysis status helper unit tests (four-stage flow)
 */

import { describe, it, expect } from "vitest";
import {
  ANALYSIS_IN_PROGRESS_STATUSES,
  analysisStatusRequiresContinue,
  getAnalysisProgress,
  getAnalysisStageFromStatus,
  isAnalysisInProgress,
} from "@/shared/types/ai/analysis";

describe("analysis status helpers", () => {
  it("includes all four-stage in-progress statuses", () => {
    expect(ANALYSIS_IN_PROGRESS_STATUSES).toEqual(
      expect.arrayContaining([
        "generating_analyzer",
        "ready_insight",
        "generating_insight",
        "ready_gaze",
        "generating_gaze",
        "ready_writer",
        "generating_writer",
      ])
    );
  });

  it("treats ready_* as in progress", () => {
    expect(isAnalysisInProgress("ready_insight")).toBe(true);
    expect(isAnalysisInProgress("ready_gaze")).toBe(true);
    expect(isAnalysisInProgress("ready_writer")).toBe(true);
    expect(isAnalysisInProgress("done")).toBe(false);
    expect(isAnalysisInProgress("idle")).toBe(false);
  });

  it("identifies continue-required statuses", () => {
    expect(analysisStatusRequiresContinue("ready_insight")).toBe(true);
    expect(analysisStatusRequiresContinue("ready_gaze")).toBe(true);
    expect(analysisStatusRequiresContinue("ready_writer")).toBe(true);
    expect(analysisStatusRequiresContinue("generating_analyzer")).toBe(false);
  });

  it("maps status to monotonic progress", () => {
    expect(getAnalysisProgress("generating_analyzer")).toBe(12);
    expect(getAnalysisProgress("ready_insight")).toBe(25);
    expect(getAnalysisProgress("generating_insight")).toBe(37);
    expect(getAnalysisProgress("ready_gaze")).toBe(50);
    expect(getAnalysisProgress("generating_gaze")).toBe(62);
    expect(getAnalysisProgress("ready_writer")).toBe(75);
    expect(getAnalysisProgress("generating_writer")).toBe(87);
    expect(getAnalysisProgress("done")).toBe(100);
  });

  it("derives UI stage from compound status", () => {
    expect(getAnalysisStageFromStatus("ready_insight")).toBe("analyzer");
    expect(getAnalysisStageFromStatus("ready_gaze")).toBe("insight");
    expect(getAnalysisStageFromStatus("ready_writer")).toBe("gaze");
    expect(getAnalysisStageFromStatus("generating_writer")).toBe("writer");
  });
});
