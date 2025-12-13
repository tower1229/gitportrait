/**
 * Writer Module
 *
 * Final stage of the pipeline.
 * Generates BILINGUAL tagline and image prompt from deep analyzer output.
 * Locked to movie_poster_v1 style.
 */

import type { ILLMClient } from "../clients/types";
import { BaseModule } from "./base-module";
import type { PipelineInput, DeepAnalyzerOutput, WriterOutput, BilingualText } from "./types";
import {
  buildWriterSystemPrompt,
  buildWriterUserPrompt,
  PROMPT_VERSION,
} from "../prompts/writer";

/**
 * Writer Module Input
 */
interface WriterInput {
  pipelineInput: PipelineInput;
  deepAnalyzerOutput: DeepAnalyzerOutput;
}

/**
 * Writer Module
 *
 * Generates:
 * - Bilingual tagline (English + Chinese)
 * - Bilingual explanation (why)
 * - Movie poster image prompt (English only)
 */
export class WriterModule extends BaseModule<WriterInput, WriterOutput> {
  constructor(client: ILLMClient) {
    super("Writer", "writer", client);
  }

  protected async process(input: WriterInput): Promise<WriterOutput> {
    this.reportProgress(10, "Preparing creative writing...");

    const systemPrompt = buildWriterSystemPrompt();
    const userPrompt = buildWriterUserPrompt(
      input.pipelineInput.userData,
      input.deepAnalyzerOutput
    );

    this.reportProgress(30, "Generating bilingual tagline and image prompt...");

    const result = await this.callLLMWithJSON<Omit<WriterOutput, "promptVersion">>({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.8, // Higher creativity for taglines
      max_tokens: 1500, // Increased for bilingual content
    });

    this.reportProgress(80, "Validating bilingual writer output...");

    // Validate bilingual output
    this.validateOutput(result);

    // Add prompt version
    return {
      ...result,
      promptVersion: PROMPT_VERSION,
    };
  }

  private validateBilingualText(text: unknown, fieldName: string): asserts text is BilingualText {
    if (!text || typeof text !== "object") {
      throw new Error(`Invalid writer output: ${fieldName} must be a bilingual object`);
    }

    const biText = text as Record<string, unknown>;
    if (typeof biText.en !== "string" || !biText.en) {
      throw new Error(`Invalid writer output: ${fieldName}.en is missing or invalid`);
    }
    if (typeof biText.zh !== "string" || !biText.zh) {
      throw new Error(`Invalid writer output: ${fieldName}.zh is missing or invalid`);
    }
  }

  private validateOutput(output: Omit<WriterOutput, "promptVersion">): void {
    // Validate bilingual tagline
    this.validateBilingualText(output.tagline, "tagline");

    if (output.tagline.en.length > 150) {
      throw new Error("Invalid writer output: English tagline too long (max 150 chars)");
    }
    if (output.tagline.zh.length > 80) {
      throw new Error("Invalid writer output: Chinese tagline too long (max 80 chars)");
    }

    // Validate bilingual why
    this.validateBilingualText(output.why, "why");

    // Validate imagePrompt (always English)
    if (!output.imagePrompt || typeof output.imagePrompt !== "string") {
      throw new Error("Invalid writer output: missing imagePrompt");
    }

    if (output.imagePrompt.length < 50) {
      throw new Error("Invalid writer output: imagePrompt too short");
    }
  }
}

export type { WriterInput };

