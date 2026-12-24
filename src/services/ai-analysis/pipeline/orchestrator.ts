/**
 * Analysis Pipeline Orchestrator
 *
 * 协调四阶段 AI Analysis 生成流水线：
 * 1. Analyzer -> 多维结构化分析 (0-25%)
 * 2. Insight -> 洞见分析 (25-50%)
 * 3. Gaze -> 凝视分析 (50-75%)
 * 4. Writer -> 机灵鬼角色文案生成 (75-100%)
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import type {
  AnalysisPipelineInput,
  AnalysisPipelineOutput,
  AnalysisProgressCallback,
  AnalysisAnalyzerOutput,
  AnalysisDeepAnalysisOutput,
  AnalysisWriterOutput,
  ResumeFrom,
} from "./types";
import type { AnalysisStage } from "./types";
import { AnalysisAnalyzerModule } from "./analyzer";
import { AnalysisInsightModule } from "./insight";
import { AnalysisGazeModule } from "./gaze";
import { AnalysisWriterModule } from "./writer";
import type { AnalysisComputationService } from "../../github/architecture/analysis-computation-service";
import type { AiStageModels } from "@/shared/constants/ai-models";

/** Analyzer is mostly algorithmic; 20s is sufficient. */
export const ANALYZER_STAGE_TIMEOUT_MS = 20_000;
/** LLM stages: must stay under waitUntil 30s wall clock (28s buffer). */
export const WAITUNTIL_STAGE_TIMEOUT_MS = 28_000;

/**
 * Stage completion callback type
 */
export type StageCompleteCallback = (
  stage: "analyzer" | "insight" | "gaze" | "writer",
  partialResult: Partial<AnalysisPipelineOutput>
) => void;

export type StageExecutionContext = {
  analyzerResult?: AnalysisAnalyzerOutput;
  insightText?: string;
  portraitText?: string;
};

export type StageExecutionResult =
  | {
      success: true;
      stage: "analyzer";
      analyzerResult: AnalysisAnalyzerOutput;
    }
  | {
      success: true;
      stage: "insight";
      analyzerResult: AnalysisAnalyzerOutput;
      insightText: string;
    }
  | {
      success: true;
      stage: "gaze";
      analyzerResult: AnalysisAnalyzerOutput;
      insightText: string;
      portraitText: string;
    }
  | {
      success: true;
      stage: "writer";
      analyzerResult: AnalysisAnalyzerOutput;
      deepAnalysisResult: AnalysisDeepAnalysisOutput;
      writerResult: AnalysisWriterOutput;
    }
  | {
      success: false;
      stage: "analyzer" | "insight" | "gaze" | "writer";
      error: string;
    };

/**
 * Analysis Pipeline Orchestrator
 *
 * 执行四阶段流水线，按顺序传递数据，
 * 报告进度，处理错误。
 */
export class AnalysisPipelineOrchestrator {
  private readonly client: ILLMClient;
  private readonly stageModels: AiStageModels;
  private readonly computationService?: AnalysisComputationService;
  private onProgress?: AnalysisProgressCallback;
  private onStageComplete?: StageCompleteCallback;

  constructor(
    client: ILLMClient,
    stageModels: AiStageModels,
    computationService?: AnalysisComputationService
  ) {
    this.client = client;
    this.stageModels = stageModels;
    this.computationService = computationService;
  }

  /**
   * 设置进度回调
   */
  setProgressCallback(callback: AnalysisProgressCallback): void {
    this.onProgress = callback;
  }

  /**
   * 设置阶段完成回调
   * 每个阶段完成后会调用此回调，用于保存部分结果
   */
  setStageCompleteCallback(callback: StageCompleteCallback): void {
    this.onStageComplete = callback;
  }

  /**
   * Execute a single pipeline stage (one waitUntil window).
   */
  async executeStage(
    stage: "analyzer" | "insight" | "gaze" | "writer",
    input: AnalysisPipelineInput,
    context: StageExecutionContext = {}
  ): Promise<StageExecutionResult> {
    try {
      switch (stage) {
        case "analyzer": {
          this.reportProgress("analyzer", 0, "Starting analysis...");
          const analyzerResult = await this.runAnalyzer(input);
          if (!analyzerResult) {
            return {
              success: false,
              stage: "analyzer",
              error: "Analyzer stage failed",
            };
          }
          return { success: true, stage: "analyzer", analyzerResult };
        }
        case "insight": {
          if (!context.analyzerResult) {
            return {
              success: false,
              stage: "insight",
              error: "Cannot run insight: analyzerResult is required",
            };
          }
          const insightText = await this.runInsight(
            input,
            context.analyzerResult
          );
          if (!insightText) {
            return {
              success: false,
              stage: "insight",
              error: "Insight stage failed",
            };
          }
          return {
            success: true,
            stage: "insight",
            analyzerResult: context.analyzerResult,
            insightText,
          };
        }
        case "gaze": {
          if (!context.analyzerResult || !context.insightText) {
            return {
              success: false,
              stage: "gaze",
              error: "Cannot run gaze: analyzerResult and insightText are required",
            };
          }
          const portraitText = await this.runGaze(
            input,
            context.analyzerResult,
            context.insightText
          );
          if (!portraitText) {
            return {
              success: false,
              stage: "gaze",
              error: "Gaze stage failed",
            };
          }
          return {
            success: true,
            stage: "gaze",
            analyzerResult: context.analyzerResult,
            insightText: context.insightText,
            portraitText,
          };
        }
        case "writer": {
          if (
            !context.analyzerResult ||
            !context.insightText ||
            !context.portraitText
          ) {
            return {
              success: false,
              stage: "writer",
              error:
                "Cannot run writer: analyzerResult, insightText, and portraitText are required",
            };
          }
          const deepAnalysisResult: AnalysisDeepAnalysisOutput = {
            status: "success",
            content: {
              insight: context.insightText,
              portrait: context.portraitText,
            },
            metadata: {
              insightProcessingTime: 0,
              portraitProcessingTime: 0,
              totalProcessingTime: 0,
              analysisItemsCount: context.analyzerResult.content?.length || 0,
              llmModel: this.stageModels.writer,
            },
          };
          this.reportProgress("writer", 75, "Starting creative writing...");
          const writerResult = await this.runWriter(
            input,
            deepAnalysisResult,
            context.analyzerResult
          );
          if (!writerResult) {
            return {
              success: false,
              stage: "writer",
              error: "Writer stage failed",
            };
          }
          return {
            success: true,
            stage: "writer",
            analyzerResult: context.analyzerResult,
            deepAnalysisResult,
            writerResult,
          };
        }
        default: {
          const _exhaustive: never = stage;
          return {
            success: false,
            stage: "analyzer",
            error: `Unknown stage: ${_exhaustive}`,
          };
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown stage error";
      return { success: false, stage, error: message };
    }
  }

  /**
   * 执行完整 Pipeline
   * @param input Pipeline 输入
   * @param resumeFrom 可选的断点续传参数，如果提供则从指定阶段继续执行
   */
  async execute(
    input: AnalysisPipelineInput,
    resumeFrom?: ResumeFrom
  ): Promise<AnalysisPipelineOutput> {
    const startTime = Date.now();
    const isResuming = !!resumeFrom;
    console.log(
      `[AnalysisPipelineOrchestrator] Starting pipeline execution${isResuming ? ` (resuming from ${resumeFrom.stage})` : ""}...`
    );

    try {
      // Stage 1: Analyzer (0-25%)
      let analyzerResult: AnalysisAnalyzerOutput | null = null;

      if (!resumeFrom || resumeFrom.stage === "analyzer") {
        // 从头开始或从 Analyzer 阶段开始
        console.log(`[AnalysisPipelineOrchestrator] Stage 1: Starting Analyzer...`);
        this.reportProgress("analyzer", 0, "Starting analysis...");
        analyzerResult = await this.runAnalyzer(input);
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 1: Analyzer completed`,
          analyzerResult ? "success" : "failed"
        );

        if (!analyzerResult) {
          return this.createFailedOutput("Analyzer stage failed", startTime, "analyzer");
        }
      } else {
        // 跳过 Analyzer 阶段，使用已有的结果
        if (!resumeFrom.analyzerResult) {
          throw new Error("Cannot resume: analyzerResult is required but missing");
        }
        analyzerResult = resumeFrom.analyzerResult;
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 1: Skipping Analyzer (using existing result)`
        );
        this.reportProgress("analyzer", 25, "Using existing analyzer result");
      }

      // Stage 2: Insight (25-50%)
      let insightText: string | null = null;

      if (!resumeFrom || resumeFrom.stage === "analyzer" || resumeFrom.stage === "insight") {
        // 需要执行 Insight 阶段
        console.log(`[AnalysisPipelineOrchestrator] Stage 2: Starting Insight analysis...`);
        insightText = await this.runInsight(input, analyzerResult);
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 2: Insight completed`,
          insightText ? "success" : "failed"
        );

        if (!insightText) {
          return this.createFailedOutput("Insight stage failed", startTime, "insight", {
            analyzer: analyzerResult,
          });
        }
      } else {
        // 跳过 Insight 阶段，使用已有的结果
        if (!resumeFrom.insightText) {
          throw new Error("Cannot resume: insightText is required but missing");
        }
        insightText = resumeFrom.insightText;
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 2: Skipping Insight (using existing result)`
        );
        this.reportProgress("insight", 50, "Using existing insight result");
      }

      // Stage 3: Gaze (50-75%)
      let portraitText: string | null = null;

      if (!resumeFrom || resumeFrom.stage === "analyzer" || resumeFrom.stage === "insight" || resumeFrom.stage === "gaze") {
        // 需要执行 Gaze 阶段
        console.log(`[AnalysisPipelineOrchestrator] Stage 3: Starting Gaze analysis...`);
        portraitText = await this.runGaze(input, analyzerResult, insightText);
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 3: Gaze completed`,
          portraitText ? "success" : "failed"
        );

        if (!portraitText) {
          return this.createFailedOutput("Gaze stage failed", startTime, "gaze", {
            analyzer: analyzerResult,
          });
        }
      } else {
        // 跳过 Gaze 阶段，使用已有的结果
        if (!resumeFrom.portraitText) {
          throw new Error("Cannot resume: portraitText is required but missing");
        }
        portraitText = resumeFrom.portraitText;
        console.log(
          `[AnalysisPipelineOrchestrator] Stage 3: Skipping Gaze (using existing result)`
        );
        this.reportProgress("gaze", 75, "Using existing gaze result");
      }

      // Create a compatible deepAnalysisOutput for Writer module
      const deepAnalysisResult: AnalysisDeepAnalysisOutput = {
        status: "success",
        content: {
          insight: insightText,
          portrait: portraitText,
        },
        metadata: {
          insightProcessingTime: 0,
          portraitProcessingTime: 0,
          totalProcessingTime: 0,
          analysisItemsCount: analyzerResult.content?.length || 0,
          llmModel: this.stageModels.writer,
        },
      };

      // Stage 4: Writer (75-100%)
      console.log(`[AnalysisPipelineOrchestrator] Stage 4: Starting Writer...`);
      this.reportProgress("writer", 75, "Starting creative writing...");
      const writerResult = await this.runWriter(input, deepAnalysisResult, analyzerResult);
      console.log(
        `[AnalysisPipelineOrchestrator] Stage 4: Writer completed`,
        writerResult ? "success" : "failed"
      );

      if (!writerResult) {
        return this.createFailedOutput("Writer stage failed", startTime, "writer", {
          analyzer: analyzerResult,
          deepAnalysis: deepAnalysisResult,
        });
      }

      // Success - Pipeline completed
      this.reportProgress("writer", 100, "Pipeline completed successfully");

      return {
        status: "success",
        analyzer: analyzerResult,
        deepAnalysis: deepAnalysisResult,
        writer: writerResult,
        processingTime: Date.now() - startTime,
      };
    } catch (error) {
      console.error("[AnalysisPipelineOrchestrator] Pipeline execution failed:", error);
      return this.createFailedOutput(
        error instanceof Error ? error.message : "Unknown error",
        startTime
      );
    }
  }

  /**
   * 超时控制工具函数
   * 为阶段执行添加超时包装，并传递 AbortSignal 给执行函数
   */
  private async withTimeout<T>(
    executeFn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    stageName: string
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const result = await executeFn(controller.signal);
      clearTimeout(timeoutId);
      return result;
    } catch (error) {
      clearTimeout(timeoutId);

      // AbortError 识别
      if ((error as Error).name === "AbortError") {
        throw new Error(`${stageName} stage timeout after ${timeoutMs}ms`);
      }

      // 包装其他错误
      throw error;
    }
  }

  /**
   * 运行 Analyzer 阶段 (0-25%)
   */
  private async runAnalyzer(
    input: AnalysisPipelineInput
  ): Promise<AnalysisAnalyzerOutput | null> {
    const analyzer = new AnalysisAnalyzerModule(
      this.client,
      this.stageModels,
      this.computationService
    );

    if (this.onProgress) {
      analyzer.setProgressCallback((progress) => {
        // Scale progress to 0-25 range
        this.reportProgress(
          "analyzer",
          Math.round(progress.progress * 0.25),
          progress.message
        );
      });
    }

    const result = await this.withTimeout(
      async (signal) => {
        return await analyzer.execute(input, signal);
      },
      ANALYZER_STAGE_TIMEOUT_MS,
      "Analyzer"
    );

    if (!result.success || !result.data) {
      console.error("[AnalysisPipelineOrchestrator] Analyzer failed:", result.error);
      return null;
    }

    this.reportProgress("analyzer", 25, "Analysis complete");

    // 触发阶段完成回调
    if (this.onStageComplete) {
      this.onStageComplete("analyzer", {
        analyzer: result.data,
      });
    }

    return result.data;
  }

  /**
   * 运行 Insight 阶段 (25-50%)
   */
  private async runInsight(
    input: AnalysisPipelineInput,
    analyzerOutput: AnalysisAnalyzerOutput
  ): Promise<string | null> {
    const insight = new AnalysisInsightModule(this.client, this.stageModels);

    if (this.onProgress) {
      insight.setProgressCallback((progress) => {
        // Scale progress to 25-50 range
        this.reportProgress(
          "insight",
          25 + Math.round(progress.progress * 0.25),
          progress.message
        );
      });
    }

    const result = await this.withTimeout(
      async (signal) => {
        return await insight.execute(
          {
            pipelineInput: input,
            analyzerOutput,
          },
          signal
        );
      },
      WAITUNTIL_STAGE_TIMEOUT_MS,
      "Insight"
    );

    if (!result.success || !result.data) {
      console.error("[AnalysisPipelineOrchestrator] Insight failed:", result.error);
      return null;
    }

    this.reportProgress("insight", 50, "Insight analysis complete");

    // 触发阶段完成回调
    if (this.onStageComplete) {
      this.onStageComplete("insight", {
        analyzer: analyzerOutput,
        deepAnalysis: {
          status: "success",
          content: {
            insight: result.data,
            portrait: "",
          },
          metadata: {
            insightProcessingTime: 0,
            portraitProcessingTime: 0,
            totalProcessingTime: 0,
            analysisItemsCount: analyzerOutput.content?.length || 0,
            llmModel: this.stageModels.insight,
          },
        },
      });
    }

    return result.data;
  }

  /**
   * 运行 Gaze 阶段 (50-75%)
   */
  private async runGaze(
    input: AnalysisPipelineInput,
    analyzerOutput: AnalysisAnalyzerOutput,
    insightText: string
  ): Promise<string | null> {
    const gaze = new AnalysisGazeModule(this.client, this.stageModels);

    if (this.onProgress) {
      gaze.setProgressCallback((progress) => {
        // Scale progress to 50-75 range
        this.reportProgress(
          "gaze",
          50 + Math.round(progress.progress * 0.25),
          progress.message
        );
      });
    }

    const result = await this.withTimeout(
      async (signal) => {
        return await gaze.execute(
          {
            pipelineInput: input,
            analyzerOutput,
            insightText,
          },
          signal
        );
      },
      WAITUNTIL_STAGE_TIMEOUT_MS,
      "Gaze"
    );

    if (!result.success || !result.data) {
      console.error("[AnalysisPipelineOrchestrator] Gaze failed:", result.error);
      return null;
    }

    this.reportProgress("gaze", 75, "Gaze analysis complete");

    // 触发阶段完成回调
    if (this.onStageComplete) {
      this.onStageComplete("gaze", {
        analyzer: analyzerOutput,
        deepAnalysis: {
          status: "success",
          content: {
            insight: insightText,
            portrait: result.data,
          },
          metadata: {
            insightProcessingTime: 0,
            portraitProcessingTime: 0,
            totalProcessingTime: 0,
            analysisItemsCount: analyzerOutput.content?.length || 0,
            llmModel: this.stageModels.gaze,
          },
        },
      });
    }

    return result.data;
  }

  /**
   * 运行 Writer 阶段 (75-100%)
   * 注意：需要 analyzerResult 和 deepAnalysisResult 用于阶段完成回调
   */
  private async runWriter(
    input: AnalysisPipelineInput,
    deepAnalysisOutput: AnalysisDeepAnalysisOutput,
    analyzerResult?: AnalysisAnalyzerOutput
  ): Promise<AnalysisWriterOutput | null> {
    const writer = new AnalysisWriterModule(this.client, this.stageModels);

    if (this.onProgress) {
      writer.setProgressCallback((progress) => {
        // Scale progress to 75-100 range
        this.reportProgress(
          "writer",
          75 + Math.round(progress.progress * 0.25),
          progress.message
        );
      });
    }

    const result = await this.withTimeout(
      async (signal) => {
        return await writer.execute(
          {
            pipelineInput: input,
            deepAnalysisOutput,
          },
          signal
        );
      },
      WAITUNTIL_STAGE_TIMEOUT_MS,
      "Writer"
    );

    if (!result.success || !result.data) {
      console.error("[AnalysisPipelineOrchestrator] Writer failed:", result.error);
      return null;
    }

    this.reportProgress("writer", 100, "Writing complete");

    // 触发阶段完成回调
    if (this.onStageComplete && analyzerResult) {
      this.onStageComplete("writer", {
        analyzer: analyzerResult,
        deepAnalysis: deepAnalysisOutput,
        writer: result.data,
      });
    }

    return result.data;
  }

  /**
   * 报告进度
   */
  private reportProgress(
    stage: AnalysisStage,
    progress: number,
    message?: string
  ): void {
    if (this.onProgress) {
      this.onProgress({
        stage,
        progress,
        message,
      });
    }
  }

  /**
   * 创建失败输出
   */
  private createFailedOutput(
    error: string,
    startTime: number,
    failedStage?: AnalysisStage,
    partialResults?: {
      analyzer?: AnalysisAnalyzerOutput;
      deepAnalysis?: AnalysisDeepAnalysisOutput;
      writer?: AnalysisWriterOutput;
    }
  ): AnalysisPipelineOutput {
    return {
      status: "failed",
      error,
      failedStage,
      analyzer: partialResults?.analyzer,
      deepAnalysis: partialResults?.deepAnalysis,
      writer: partialResults?.writer,
      processingTime: Date.now() - startTime,
    };
  }
}
