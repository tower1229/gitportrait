/**
 * Pipeline Orchestrator
 *
 * Coordinates the three-stage AI Brief generation pipeline:
 * 1. Analyzer -> Extracts structured insights
 * 2. DeepAnalyzer -> Generates portrait and persona
 * 3. Writer -> Creates tagline and image prompt
 */

import type { ILLMClient } from "../clients/types";
import type {
  PipelineInput,
  PipelineOutput,
  BriefResult,
  ProgressCallback,
  AnalyzerOutput,
  DeepAnalyzerOutput,
  WriterOutput,
} from "./types";
import { AnalyzerModule } from "./analyzer";
import { DeepAnalyzerModule } from "./deep-analyzer";
import { WriterModule } from "./writer";

/**
 * Pipeline Orchestrator
 *
 * Executes the three-stage pipeline in sequence,
 * passing outputs from each stage to the next.
 */
export class PipelineOrchestrator {
  private readonly client: ILLMClient;
  private onProgress?: ProgressCallback;

  constructor(client: ILLMClient) {
    this.client = client;
  }

  /**
   * Set progress callback for real-time updates
   */
  setProgressCallback(callback: ProgressCallback): void {
    this.onProgress = callback;
  }

  /**
   * Execute the full pipeline
   */
  async execute(input: PipelineInput): Promise<PipelineOutput> {
    const startTime = Date.now();
    console.log(`[PipelineOrchestrator] Starting pipeline execution...`);

    try {
      // Stage 1: Analyzer
      console.log(`[PipelineOrchestrator] Stage 1: Starting Analyzer...`);
      this.reportProgress("analyzer", 0, "Starting analysis...");
      const analyzerResult = await this.runAnalyzer(input);
      console.log(
        `[PipelineOrchestrator] Stage 1: Analyzer completed`,
        analyzerResult ? "success" : "failed"
      );

      if (!analyzerResult) {
        return this.createFailedOutput("Analyzer stage failed", startTime);
      }

      // Stage 2: Deep Analyzer
      console.log(`[PipelineOrchestrator] Stage 2: Starting DeepAnalyzer...`);
      this.reportProgress("deepAnalyzer", 0, "Starting deep analysis...");
      const deepAnalyzerResult = await this.runDeepAnalyzer(
        input,
        analyzerResult
      );
      console.log(
        `[PipelineOrchestrator] Stage 2: DeepAnalyzer completed`,
        deepAnalyzerResult ? "success" : "failed"
      );

      if (!deepAnalyzerResult) {
        return this.createFailedOutput("DeepAnalyzer stage failed", startTime);
      }

      // Stage 3: Writer
      console.log(`[PipelineOrchestrator] Stage 3: Starting Writer...`);
      this.reportProgress("writer", 0, "Starting creative writing...");
      const writerResult = await this.runWriter(input, deepAnalyzerResult);
      console.log(
        `[PipelineOrchestrator] Stage 3: Writer completed`,
        writerResult ? "success" : "failed"
      );

      if (!writerResult) {
        return this.createFailedOutput("Writer stage failed", startTime);
      }

      // Success
      return {
        status: "success",
        analyzer: analyzerResult,
        deepAnalyzer: deepAnalyzerResult,
        writer: writerResult,
        processingTime: Date.now() - startTime,
      };
    } catch (error) {
      console.error("Pipeline execution failed:", error);
      return this.createFailedOutput(
        error instanceof Error ? error.message : "Unknown error",
        startTime
      );
    }
  }

  /**
   * Run analyzer stage
   */
  private async runAnalyzer(
    input: PipelineInput
  ): Promise<AnalyzerOutput | null> {
    const analyzer = new AnalyzerModule(this.client);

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
      console.error("Analyzer failed:", result.error);
      return null;
    }

    this.reportProgress("analyzer", 33, "Analysis complete");
    return result.data;
  }

  /**
   * Run deep analyzer stage
   */
  private async runDeepAnalyzer(
    input: PipelineInput,
    analyzerOutput: AnalyzerOutput
  ): Promise<DeepAnalyzerOutput | null> {
    const deepAnalyzer = new DeepAnalyzerModule(this.client);

    if (this.onProgress) {
      deepAnalyzer.setProgressCallback((progress) => {
        // Scale progress to 33-66 range
        this.reportProgress(
          "deepAnalyzer",
          33 + Math.round(progress.progress * 0.33),
          progress.message
        );
      });
    }

    const result = await deepAnalyzer.execute({
      pipelineInput: input,
      analyzerOutput,
    });

    if (!result.success || !result.data) {
      console.error("DeepAnalyzer failed:", result.error);
      return null;
    }

    this.reportProgress("deepAnalyzer", 66, "Deep analysis complete");
    return result.data;
  }

  /**
   * Run writer stage
   */
  private async runWriter(
    input: PipelineInput,
    deepAnalyzerOutput: DeepAnalyzerOutput
  ): Promise<WriterOutput | null> {
    const writer = new WriterModule(this.client);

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
      deepAnalyzerOutput,
    });

    if (!result.success || !result.data) {
      console.error("Writer failed:", result.error);
      return null;
    }

    this.reportProgress("writer", 100, "Writing complete");
    return result.data;
  }

  /**
   * Report progress
   */
  private reportProgress(
    stage: "analyzer" | "deepAnalyzer" | "writer",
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
   * Create failed output
   */
  private createFailedOutput(error: string, startTime: number): PipelineOutput {
    return {
      status: "failed",
      error,
      processingTime: Date.now() - startTime,
    };
  }

  /**
   * Extract brief result from pipeline output
   */
  static extractBriefResult(
    output: PipelineOutput,
    locale: "en" | "zh" = "en"
  ): BriefResult | null {
    if (output.status !== "success" || !output.writer) {
      return null;
    }

    return {
      tagline: output.writer.tagline.en,
      taglineZh: output.writer.tagline.zh,
      why: output.writer.why.en,
      whyZh: output.writer.why.zh,
      imagePrompt: output.writer.imagePrompt,
      promptVersion: output.writer.promptVersion,
      locale,
    };
  }
}
