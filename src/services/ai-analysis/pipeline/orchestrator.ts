/**
 * Analysis Pipeline Orchestrator
 *
 * 协调四阶段 AI Analysis 生成流水线：
 * 1. Analyzer -> 12项结构化分析 (0-25%)
 * 2. Insight -> 洞见分析 (25-50%)
 * 3. Gaze -> 凝视分析 (50-75%)
 * 4. Writer -> 机灵鬼角色文案生成 (75-100%)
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
import type { PortraitPipelineStage } from "@/shared/types/ai/portrait";
import { PortraitAnalyzerModule } from "./analyzer";
import { PortraitDeepAnalysisModule } from "./deep-analysis";
import { PortraitWriterModule } from "./writer";
import type { AnalysisComputationService } from "../../github/architecture/analysis-computation-service";

/**
 * Analysis Pipeline Orchestrator
 *
 * 执行四阶段流水线，按顺序传递数据，
 * 报告进度，处理错误。
 */
export class AnalysisOrchestrator {
  private readonly client: ILLMClient;
  private readonly computationService?: AnalysisComputationService;
  private onProgress?: PortraitProgressCallback;

  constructor(client: ILLMClient, computationService?: AnalysisComputationService) {
    this.client = client;
    this.computationService = computationService;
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
    console.log(`[AnalysisOrchestrator] Starting pipeline execution...`);

    try {
      // Stage 1: Analyzer (0-25%)
      console.log(`[AnalysisOrchestrator] Stage 1: Starting Analyzer...`);
      this.reportProgress("analyzer", 0, "Starting analysis...");
      const analyzerResult = await this.runAnalyzer(input);
      console.log(
        `[AnalysisOrchestrator] Stage 1: Analyzer completed`,
        analyzerResult ? "success" : "failed"
      );

      if (!analyzerResult) {
        return this.createFailedOutput("Analyzer stage failed", startTime, "analyzer");
      }

      // Stage 2 & 3: Insight and Gaze (25-75%)
      // DeepAnalysis 模块内部会分别报告 insight 和 gaze 阶段
      console.log(`[AnalysisOrchestrator] Stage 2-3: Starting Insight and Gaze analysis...`);
      const deepAnalysisResult = await this.runDeepAnalysis(input, analyzerResult);
      console.log(
        `[AnalysisOrchestrator] Stage 2-3: Insight and Gaze completed`,
        deepAnalysisResult ? "success" : "failed"
      );

      if (!deepAnalysisResult) {
        return this.createFailedOutput("DeepAnalysis stage failed", startTime, "gaze", {
          analyzer: analyzerResult,
        });
      }

      // Stage 4: Writer (75-100%)
      console.log(`[AnalysisOrchestrator] Stage 4: Starting Writer...`);
      this.reportProgress("writer", 75, "Starting creative writing...");
      const writerResult = await this.runWriter(input, deepAnalysisResult);
      console.log(
        `[AnalysisOrchestrator] Stage 4: Writer completed`,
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
      console.error("[AnalysisOrchestrator] Pipeline execution failed:", error);
      return this.createFailedOutput(
        error instanceof Error ? error.message : "Unknown error",
        startTime
      );
    }
  }

  /**
   * 运行 Analyzer 阶段 (0-25%)
   */
  private async runAnalyzer(
    input: PortraitPipelineInput
  ): Promise<PortraitAnalyzerOutput | null> {
    const analyzer = new PortraitAnalyzerModule(this.client, this.computationService);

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

    const result = await analyzer.execute(input);

    if (!result.success || !result.data) {
      console.error("[AnalysisOrchestrator] Analyzer failed:", result.error);
      return null;
    }

    this.reportProgress("analyzer", 25, "Analysis complete");
    return result.data;
  }

  /**
   * 运行 DeepAnalysis 阶段 (包含 Insight 和 Gaze，25-75%)
   * DeepAnalysis 模块内部会分别报告 insight 和 gaze 阶段
   */
  private async runDeepAnalysis(
    input: PortraitPipelineInput,
    analyzerOutput: PortraitAnalyzerOutput
  ): Promise<PortraitDeepAnalysisOutput | null> {
    const deepAnalysis = new PortraitDeepAnalysisModule(this.client);

    if (this.onProgress) {
      deepAnalysis.setProgressCallback((progress) => {
        // DeepAnalysis 模块会分别报告 insight 和 gaze 阶段
        // 需要将进度映射到 25-75% 范围
        let mappedProgress: number;
        let mappedStage: PortraitPipelineStage;

        if (progress.stage === "insight") {
          // Insight 阶段：25-50%
          mappedProgress = 25 + Math.round(progress.progress * 0.25);
          mappedStage = "insight";
        } else if (progress.stage === "gaze") {
          // Gaze 阶段：50-75%
          mappedProgress = 50 + Math.round(progress.progress * 0.25);
          mappedStage = "gaze";
        } else {
          // 兜底：使用原始进度和阶段
          mappedProgress = 25 + Math.round(progress.progress * 0.5);
          mappedStage = progress.stage;
        }

        this.reportProgress(mappedStage, mappedProgress, progress.message);
      });
    }

    const result = await deepAnalysis.execute({
      pipelineInput: input,
      analyzerOutput,
    });

    if (!result.success || !result.data) {
      console.error("[AnalysisOrchestrator] DeepAnalysis failed:", result.error);
      return null;
    }

    // Gaze 阶段完成时，进度应该是 75%
    this.reportProgress("gaze", 75, "Deep analysis complete");
    return result.data;
  }

  /**
   * 运行 Writer 阶段 (75-100%)
   */
  private async runWriter(
    input: PortraitPipelineInput,
    deepAnalysisOutput: PortraitDeepAnalysisOutput
  ): Promise<PortraitWriterOutput | null> {
    const writer = new PortraitWriterModule(this.client);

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

    const result = await writer.execute({
      pipelineInput: input,
      deepAnalysisOutput,
    });

    if (!result.success || !result.data) {
      console.error("[AnalysisOrchestrator] Writer failed:", result.error);
      return null;
    }

    this.reportProgress("writer", 100, "Writing complete");
    return result.data;
  }

  /**
   * 报告进度
   */
  private reportProgress(
    stage: PortraitPipelineStage,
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
    failedStage?: PortraitPipelineStage,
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
