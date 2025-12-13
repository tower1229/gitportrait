/**
 * Deep Analyzer Module
 *
 * Second stage of the pipeline.
 * Generates insights and developer portrait from analyzer output.
 */

import type { ILLMClient } from "../clients/types";
import { BaseModule } from "./base-module";
import type { PipelineInput, AnalyzerOutput, DeepAnalyzerOutput } from "./types";
import {
  buildDeepAnalyzerSystemPrompt,
  buildDeepAnalyzerUserPrompt,
} from "../prompts/deep-analyzer";

/**
 * Deep Analyzer Input
 */
interface DeepAnalyzerInput {
  pipelineInput: PipelineInput;
  analyzerOutput: AnalyzerOutput;
}

/**
 * Deep Analyzer Module
 *
 * Generates:
 * - Developer insights (strengths, unique traits, potential)
 * - Narrative portrait
 * - Persona definition
 * - Unique traits list
 */
export class DeepAnalyzerModule extends BaseModule<DeepAnalyzerInput, DeepAnalyzerOutput> {
  constructor(client: ILLMClient) {
    super("DeepAnalyzer", "deepAnalyzer", client);
  }

  protected async process(input: DeepAnalyzerInput): Promise<DeepAnalyzerOutput> {
    this.reportProgress(10, "Preparing deep analysis...");

    const systemPrompt = buildDeepAnalyzerSystemPrompt();
    const userPrompt = buildDeepAnalyzerUserPrompt(
      input.pipelineInput.userData,
      input.analyzerOutput
    );

    this.reportProgress(30, "Generating insights and portrait...");

    const result = await this.callLLMWithJSON<DeepAnalyzerOutput>({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
      max_tokens: 1500,
    });

    this.reportProgress(80, "Validating deep analysis results...");

    // Validate result structure
    this.validateOutput(result);

    return result;
  }

  private validateOutput(output: DeepAnalyzerOutput): void {
    if (!output.insights || !Array.isArray(output.insights)) {
      throw new Error("Invalid deep analyzer output: missing insights array");
    }

    if (!output.portrait || typeof output.portrait !== "string") {
      throw new Error("Invalid deep analyzer output: missing portrait");
    }

    if (!output.persona || typeof output.persona !== "string") {
      throw new Error("Invalid deep analyzer output: missing persona");
    }

    if (output.portrait.length < 50) {
      throw new Error("Invalid deep analyzer output: portrait too short");
    }
  }
}

export type { DeepAnalyzerInput };

