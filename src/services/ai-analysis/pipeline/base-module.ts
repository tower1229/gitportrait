/**
 * AI Analysis Pipeline - Base Module
 *
 * Base class for all Analysis pipeline modules.
 * Provides common functionality for LLM calls, progress reporting, and error handling.
 *
 * Design Principles:
 * - Simple and focused: one responsibility per module
 * - Dependency injection: LLM client passed to constructor
 * - Fail fast: explicit errors, no silent failures
 * - Progress reporting: callback-based progress updates
 */

import type {
  ILLMClient,
  ChatOptions,
  ChatResponse,
} from "../../llm-clients/clients/types";
import { LLMClientError } from "../../llm-clients/clients/types";
import type {
  AiPipelineStageKey,
} from "@shared/constants/ai-models";
import {
  resolveThinkingForStage,
  resolveReasoningEffortForStage,
} from "@shared/constants/ai-models";
import type {
  PortraitPipelineStage,
  PortraitProgressCallback,
  PortraitStageProgress,
  ModuleResult,
} from "./types";

/**
 * Base Module for Analysis Pipeline Stages
 *
 * Provides common functionality:
 * - LLM client access
 * - Progress reporting
 * - Error handling
 * - Timing tracking
 */
export abstract class PortraitBaseModule<TInput, TOutput> {
  protected readonly name: string;
  protected readonly stage: PortraitPipelineStage;
  protected readonly client: ILLMClient;
  protected onProgress?: PortraitProgressCallback;

  constructor(name: string, stage: PortraitPipelineStage, client: ILLMClient) {
    this.name = name;
    this.stage = stage;
    this.client = client;
  }

  /**
   * Set progress callback
   */
  setProgressCallback(callback: PortraitProgressCallback): void {
    this.onProgress = callback;
  }

  /**
   * Execute the module
   */
  async execute(input: TInput, signal?: AbortSignal): Promise<ModuleResult<TOutput>> {
    const startTime = Date.now();

    try {
      // Report start
      this.reportProgress(0, `Starting ${this.name}...`);

      // Execute implementation
      const result = await this.process(input, signal);

      // Report completion
      this.reportProgress(100, `${this.name} completed`);

      return {
        success: true,
        data: result,
        processingTime: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(`[Analysis ${this.name}] Failed:`, error);

      return {
        success: false,
        error: errorMessage,
        processingTime: Date.now() - startTime,
      };
    }
  }

  /**
   * Abstract method to be implemented by subclasses
   * @param input Module input
   * @param signal Optional AbortSignal for cancelling the operation
   */
  protected abstract process(input: TInput, signal?: AbortSignal): Promise<TOutput>;

  /**
   * Call LLM with options (with retry for network errors)
   */
  protected async callLLM(options: ChatOptions): Promise<ChatResponse> {
    const maxRetries = 3;
    const retryDelay = 1000; // 1 second
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      console.log(
        `[Analysis ${this.name}] Calling LLM (attempt ${attempt}/${maxRetries})...`
      );
      try {
        const response = await this.client.chat(options);
        console.log(
          `[Analysis ${this.name}] LLM call successful, tokens used: ${
            response.usage?.total_tokens || "N/A"
          }`
        );
        return response;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(
          `[Analysis ${this.name}] LLM call failed (attempt ${attempt}):`,
          lastError.message
        );

        // Check if error is retryable
        const isRetryable =
          error instanceof LLMClientError
            ? error.retryable
            : lastError.message.includes("Network") ||
              lastError.message.includes("timeout");

        if (!isRetryable || attempt === maxRetries) {
          break;
        }

        // Wait before retry with exponential backoff
        const delay = retryDelay * Math.pow(2, attempt - 1);
        console.log(`[Analysis ${this.name}] Retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    // All retries failed
    if (lastError instanceof LLMClientError) {
      throw lastError;
    }
    throw new LLMClientError(
      `LLM call failed after ${maxRetries} attempts: ${
        lastError?.message || "Unknown error"
      }`,
      this.client.getProviderType(),
      "llm_call_error",
      false
    );
  }

  /**
   * Call LLM and get text response
   */
  protected async callLLMForText(options: ChatOptions): Promise<string> {
    const response = await this.callLLM(options);

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from LLM");
    }

    return content.trim();
  }

  /**
   * Call LLM with specific model and get text response
   * Supports runtime model selection for multi-model analysis
   */
  protected async callLLMForTextWithModel(
    options: ChatOptions,
    model: string
  ): Promise<string> {
    const response = await this.callLLM({
      ...options,
      model,
    });

    const choice = response.choices[0];
    const content = choice?.message?.content;
    if (!content) {
      const finishReason = choice?.finish_reason;
      if (finishReason === "length") {
        throw new Error(
          "Empty response from LLM: token limit reached during reasoning (increase max_tokens)"
        );
      }
      throw new Error("Empty response from LLM");
    }

    return content.trim();
  }

  /**
   * Call LLM with stage-specific model, thinking, and reasoning effort
   */
  protected async callLLMForStage(
    options: ChatOptions,
    stage: AiPipelineStageKey,
    model: string
  ): Promise<string> {
    return this.callLLMForTextWithModel(
      {
        ...options,
        thinking: resolveThinkingForStage(stage),
        reasoning_effort: resolveReasoningEffortForStage(stage),
      },
      model
    );
  }

  /**
   * Call LLM and parse JSON response
   */
  protected async callLLMWithJSON<T>(options: ChatOptions): Promise<T> {
    const response = await this.callLLM({
      ...options,
      response_format: { type: "json_object" },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response from LLM");
    }

    try {
      return JSON.parse(content) as T;
    } catch {
      throw new Error(
        `Failed to parse LLM response as JSON: ${content.slice(0, 100)}...`
      );
    }
  }

  /**
   * Report progress
   */
  protected reportProgress(
    progress: number,
    message?: string,
    data?: unknown
  ): void {
    if (this.onProgress) {
      this.onProgress({
        stage: this.stage,
        progress,
        message,
        data,
      });
    }
  }

  /**
   * Report progress with custom stage
   * Allows submodules to report progress for different stages (e.g., DeepAnalysis reporting insight and gaze separately)
   */
  protected reportProgressWithStage(
    stage: PortraitPipelineStage,
    progress: number,
    message?: string,
    data?: unknown
  ): void {
    if (this.onProgress) {
      this.onProgress({
        stage,
        progress,
        message,
        data,
      });
    }
  }

  /**
   * Get module name
   */
  getName(): string {
    return this.name;
  }

  /**
   * Get module stage
   */
  getStage(): PortraitPipelineStage {
    return this.stage;
  }
}
