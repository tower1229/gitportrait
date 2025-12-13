/**
 * Analyzer Module
 *
 * First stage of the pipeline.
 * Analyzes GitHub data to extract structured insights.
 */

import type { ILLMClient } from "../clients/types";
import { BaseModule } from "./base-module";
import type { PipelineInput, AnalyzerOutput } from "./types";
import {
  buildAnalyzerSystemPrompt,
  buildAnalyzerUserPrompt,
} from "../prompts/analyzer";

/**
 * Analyzer Module
 *
 * Extracts:
 * - Key metric highlights
 * - Primary strength identification
 * - Tech profile summary
 * - Activity patterns
 * - Community role
 */
export class AnalyzerModule extends BaseModule<PipelineInput, AnalyzerOutput> {
  constructor(client: ILLMClient) {
    super("Analyzer", "analyzer", client);
  }

  protected async process(input: PipelineInput): Promise<AnalyzerOutput> {
    this.reportProgress(10, "Preparing analysis...");

    const systemPrompt = buildAnalyzerSystemPrompt();
    const userPrompt = buildAnalyzerUserPrompt(input.userData, input.scores);

    this.reportProgress(30, "Analyzing GitHub data...");

    const result = await this.callLLMWithJSON<AnalyzerOutput>({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 1024,
    });

    this.reportProgress(80, "Validating analysis results...");

    // Validate result structure
    this.validateOutput(result);

    return result;
  }

  private validateOutput(output: AnalyzerOutput): void {
    if (!output.highlights || !Array.isArray(output.highlights)) {
      throw new Error("Invalid analyzer output: missing highlights array");
    }

    if (!output.primaryStrength) {
      throw new Error("Invalid analyzer output: missing primaryStrength");
    }

    if (!output.techProfile) {
      throw new Error("Invalid analyzer output: missing techProfile");
    }
  }
}

