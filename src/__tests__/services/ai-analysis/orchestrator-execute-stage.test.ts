/**
 * AnalysisPipelineOrchestrator executeStage unit tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  AnalysisPipelineOrchestrator,
  WAITUNTIL_STAGE_TIMEOUT_MS,
  ANALYZER_STAGE_TIMEOUT_MS,
} from "@/services/ai-analysis/pipeline/orchestrator";
import type { AnalysisPipelineInput } from "@/services/ai-analysis/pipeline/types";
import type { ILLMClient } from "@/services/llm-clients/clients/types";

const mockAnalyzerExecute = vi.fn();
const mockInsightExecute = vi.fn();
const mockGazeExecute = vi.fn();
const mockWriterExecute = vi.fn();

vi.mock("@/services/ai-analysis/pipeline/analyzer", () => ({
  AnalysisAnalyzerModule: class MockAnalysisAnalyzerModule {
    setProgressCallback = vi.fn();
    execute = mockAnalyzerExecute;
  },
}));

vi.mock("@/services/ai-analysis/pipeline/insight", () => ({
  AnalysisInsightModule: class MockAnalysisInsightModule {
    setProgressCallback = vi.fn();
    execute = mockInsightExecute;
  },
}));

vi.mock("@/services/ai-analysis/pipeline/gaze", () => ({
  AnalysisGazeModule: class MockAnalysisGazeModule {
    setProgressCallback = vi.fn();
    execute = mockGazeExecute;
  },
}));

vi.mock("@/services/ai-analysis/pipeline/writer", () => ({
  AnalysisWriterModule: class MockAnalysisWriterModule {
    setProgressCallback = vi.fn();
    execute = mockWriterExecute;
  },
}));

const stageModels = {
  analyzer: "deepseek-v4-flash",
  insight: "deepseek-v4-pro",
  gaze: "deepseek-v4-pro",
  writer: "deepseek-v4-pro",
};

const mockInput: AnalysisPipelineInput = {
  userId: "user-1",
  userData: {} as AnalysisPipelineInput["userData"],
  extendedData: {} as AnalysisPipelineInput["extendedData"],
  locale: "en",
};

const analyzerResult = {
  status: "success" as const,
  content: [{ name: "test", value: "v" }],
  metadata: {
    totalProcessingTime: 1,
    dataVersion: "v1",
    llmCallCount: 0,
    timestamp: Date.now(),
  },
};

const writerResult = {
  status: "success" as const,
  content: {
    generatedText: "final text",
    usedTemplate: "default",
  },
  metadata: {
    totalProcessingTime: 1,
    dataVersion: "v1",
    llmCallCount: 1,
    timestamp: Date.now(),
    usedTemplate: "default",
    templateBased: true,
    llmModel: "deepseek-v4-pro",
  },
};

describe("AnalysisPipelineOrchestrator.executeStage", () => {
  let orchestrator: AnalysisPipelineOrchestrator;
  const mockClient = { chat: vi.fn() } as unknown as ILLMClient;

  beforeEach(() => {
    vi.clearAllMocks();
    orchestrator = new AnalysisPipelineOrchestrator(mockClient, stageModels);

    mockAnalyzerExecute.mockResolvedValue({
      success: true,
      data: analyzerResult,
    });
    mockInsightExecute.mockResolvedValue({
      success: true,
      data: "insight text",
    });
    mockGazeExecute.mockResolvedValue({
      success: true,
      data: "portrait text",
    });
    mockWriterExecute.mockResolvedValue({
      success: true,
      data: writerResult,
    });
  });

  it("exports waitUntil-aligned stage timeouts", () => {
    expect(WAITUNTIL_STAGE_TIMEOUT_MS).toBe(28_000);
    expect(ANALYZER_STAGE_TIMEOUT_MS).toBe(20_000);
  });

  it("runs analyzer stage successfully", async () => {
    const result = await orchestrator.executeStage("analyzer", mockInput);

    expect(result.success).toBe(true);
    if (result.success && result.stage === "analyzer") {
      expect(result.analyzerResult).toEqual(analyzerResult);
    }
    expect(mockAnalyzerExecute).toHaveBeenCalledTimes(1);
  });

  it("runs insight stage with analyzer context", async () => {
    const result = await orchestrator.executeStage("insight", mockInput, {
      analyzerResult,
    });

    expect(result.success).toBe(true);
    if (result.success && result.stage === "insight") {
      expect(result.insightText).toBe("insight text");
    }
    expect(mockInsightExecute).toHaveBeenCalledTimes(1);
  });

  it("fails insight stage without analyzer context", async () => {
    const result = await orchestrator.executeStage("insight", mockInput);

    expect(result).toEqual({
      success: false,
      stage: "insight",
      error: "Cannot run insight: analyzerResult is required",
    });
  });

  it("runs writer stage with full context", async () => {
    const result = await orchestrator.executeStage("writer", mockInput, {
      analyzerResult,
      insightText: "insight text",
      portraitText: "portrait text",
    });

    expect(result.success).toBe(true);
    if (result.success && result.stage === "writer") {
      expect(result.writerResult.content.generatedText).toBe("final text");
    }
  });

  it("returns failure when analyzer module fails", async () => {
    mockAnalyzerExecute.mockResolvedValue({
      success: false,
      error: "analyzer error",
    });

    const result = await orchestrator.executeStage("analyzer", mockInput);

    expect(result).toEqual({
      success: false,
      stage: "analyzer",
      error: "Analyzer stage failed",
    });
  });
});
