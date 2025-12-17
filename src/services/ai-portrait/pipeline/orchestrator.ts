/**
 * Portrait Pipeline Orchestrator
 *
 * 协调三阶段 AI Portrait 生成流水线：
 * 1. Analyzer -> 12项结构化分析
 * 2. DeepAnalysis -> 洞见 + 凝视双步骤
 * 3. Writer -> 机灵鬼角色文案生成
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import type {
  PortraitPipelineInput,
  PortraitPipelineOutput,
  PortraitProgressCallback,
  PortraitAnalyzerOutput,
  PortraitDeepAnalysisOutput,
  PortraitWriterOutput,
} from "./types";
import { PortraitAnalyzerModule } from "./analyzer";
import { PortraitDeepAnalysisModule } from "./deep-analysis";
import { PortraitWriterModule } from "./writer";

/**
 * Portrait Pipeline Orchestrator
 *
 * 执行三阶段流水线，按顺序传递数据，
 * 报告进度，处理错误。
 */
export class PortraitOrchestrator {
  private readonly client: ILLMClient;
  private onProgress?: PortraitProgressCallback;

  constructor(client: ILLMClient) {
    this.client = client;
  }

  /**
   * 设置进度回调
   */
  setProgressCallback(callback: PortraitProgressCallback): void {
    this.onProgress = callback;
  }

  /**
   * 执行完整 Pipeline
   */
  async execute(input: PortraitPipelineInput): Promise<PortraitPipelineOutput> {
    const startTime = Date.now();
    console.log(`[PortraitOrchestrator] Starting pipeline execution...`);

    try {
      // Stage 1: Analyzer
      console.log(`[PortraitOrchestrator] Stage 1: Starting Analyzer...`);
      this.reportProgress("analyzer", 0, "Starting analysis...");
      const analyzerResult = await this.runAnalyzer(input);
      console.log(
        `[PortraitOrchestrator] Stage 1: Analyzer completed`,
        analyzerResult ? "success" : "failed"
      );

      if (!analyzerResult) {
        return this.createFailedOutput("Analyzer stage failed", startTime, "analyzer");
      }

      // Stage 2: DeepAnalysis
      console.log(`[PortraitOrchestrator] Stage 2: Starting DeepAnalysis...`);
      this.reportProgress("deepAnalysis", 0, "Starting deep analysis...");
      const deepAnalysisResult = await this.runDeepAnalysis(input, analyzerResult);
      console.log(
        `[PortraitOrchestrator] Stage 2: DeepAnalysis completed`,
        deepAnalysisResult ? "success" : "failed"
      );

      if (!deepAnalysisResult) {
        return this.createFailedOutput("DeepAnalysis stage failed", startTime, "deepAnalysis", {
          analyzer: analyzerResult,
        });
      }

      // Stage 3: Writer
      console.log(`[PortraitOrchestrator] Stage 3: Starting Writer...`);
      this.reportProgress("writer", 0, "Starting creative writing...");
      const writerResult = await this.runWriter(input, deepAnalysisResult);
      console.log(
        `[PortraitOrchestrator] Stage 3: Writer completed`,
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
      console.error("[PortraitOrchestrator] Pipeline execution failed:", error);
      return this.createFailedOutput(
        error instanceof Error ? error.message : "Unknown error",
        startTime
      );
    }
  }

  /**
   * 运行 Analyzer 阶段
   */
  private async runAnalyzer(
    input: PortraitPipelineInput
  ): Promise<PortraitAnalyzerOutput | null> {
    const analyzer = new PortraitAnalyzerModule(this.client);

    if (this.onProgress) {
      analyzer.setProgressCallback((progress) => {
        // Scale progress to 0-33 range
        this.reportProgress(
          "analyzer",
          Math.round(progress.progress * 0.33),
          progress.message
        );
      });
    }

    const result = await analyzer.execute(input);

    if (!result.success || !result.data) {
      console.error("[PortraitOrchestrator] Analyzer failed:", result.error);
      return null;
    }

    this.reportProgress("analyzer", 33, "Analysis complete");
    return result.data;
  }

  /**
   * 运行 DeepAnalysis 阶段
   */
  private async runDeepAnalysis(
    input: PortraitPipelineInput,
    analyzerOutput: PortraitAnalyzerOutput
  ): Promise<PortraitDeepAnalysisOutput | null> {
    const deepAnalysis = new PortraitDeepAnalysisModule(this.client);

    if (this.onProgress) {
      deepAnalysis.setProgressCallback((progress) => {
        // Scale progress to 33-66 range
        this.reportProgress(
          "deepAnalysis",
          33 + Math.round(progress.progress * 0.33),
          progress.message
        );
      });
    }

    const result = await deepAnalysis.execute({
      pipelineInput: input,
      analyzerOutput,
    });

    if (!result.success || !result.data) {
      console.error("[PortraitOrchestrator] DeepAnalysis failed:", result.error);
      return null;
    }

    this.reportProgress("deepAnalysis", 66, "Deep analysis complete");
    return result.data;
  }

  /**
   * 运行 Writer 阶段
   */
  private async runWriter(
    input: PortraitPipelineInput,
    deepAnalysisOutput: PortraitDeepAnalysisOutput
  ): Promise<PortraitWriterOutput | null> {
    const writer = new PortraitWriterModule(this.client);

    if (this.onProgress) {
      writer.setProgressCallback((progress) => {
        // Scale progress to 66-100 range
        this.reportProgress(
          "writer",
          66 + Math.round(progress.progress * 0.34),
          progress.message
        );
      });
    }

    const result = await writer.execute({
      pipelineInput: input,
      deepAnalysisOutput,
    });

    if (!result.success || !result.data) {
      console.error("[PortraitOrchestrator] Writer failed:", result.error);
      return null;
    }

    this.reportProgress("writer", 100, "Writing complete");
    return result.data;
  }

  /**
   * 报告进度
   */
  private reportProgress(
    stage: "analyzer" | "deepAnalysis" | "writer",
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
    failedStage?: "analyzer" | "deepAnalysis" | "writer",
    partialResults?: {
      analyzer?: PortraitAnalyzerOutput;
      deepAnalysis?: PortraitDeepAnalysisOutput;
      writer?: PortraitWriterOutput;
    }
  ): PortraitPipelineOutput {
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
