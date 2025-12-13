/**
 * Writer Module
 *
 * Final stage of the pipeline.
 * Generates tagline and image prompt from deep analyzer output.
 * Locked to movie_poster_v1 style.
 */

import type { ILLMClient } from "../clients/types";
import { BaseModule } from "./base-module";
import type { PipelineInput, DeepAnalyzerOutput, WriterOutput } from "./types";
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
 * - Shareable tagline
 * - Explanation (why)
 * - Movie poster image prompt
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

    this.reportProgress(30, "Generating tagline and image prompt...");

    const result = await this.callLLMWithJSON<Omit<WriterOutput, "promptVersion">>({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.8, // Higher creativity for taglines
      max_tokens: 1024,
    });

    this.reportProgress(80, "Validating writer output...");

    // Validate and enhance result
    this.validateOutput(result);

    // Add prompt version
    return {
      ...result,
      promptVersion: PROMPT_VERSION,
    };
  }

  private validateOutput(output: Omit<WriterOutput, "promptVersion">): void {
    if (!output.tagline || typeof output.tagline !== "string") {
      throw new Error("Invalid writer output: missing tagline");
    }

    if (output.tagline.length > 150) {
      throw new Error("Invalid writer output: tagline too long (max 150 chars)");
    }

    if (!output.why || typeof output.why !== "string") {
      throw new Error("Invalid writer output: missing why explanation");
    }

    if (!output.imagePrompt || typeof output.imagePrompt !== "string") {
      throw new Error("Invalid writer output: missing imagePrompt");
    }

    if (output.imagePrompt.length < 50) {
      throw new Error("Invalid writer output: imagePrompt too short");
    }
  }
}

export type { WriterInput };

