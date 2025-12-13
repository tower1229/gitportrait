/**
 * AI Brief Pipeline - Base Module
 *
 * Simplified base class for pipeline modules.
 * All modules receive LLM client via dependency injection.
 *
 * Design Principles:
 * - Simple and focused: one responsibility per module
 * - Dependency injection: LLM client passed to constructor
 * - Fail fast: explicit errors, no silent failures
 * - Progress reporting: callback-based progress updates
 */

import type { ILLMClient, ChatOptions, ChatResponse } from "../clients/types";
import { LLMClientError } from "../clients/types";
import type { PipelineStage, ProgressCallback } from "./types";

/**
 * Module execution result
 */
export interface ModuleResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  processingTime: number;
}

/**
 * Base Module for Pipeline Stages
 *
 * Provides common functionality:
 * - LLM client access
 * - Progress reporting
 * - Error handling
 * - Timing tracking
 */
export abstract class BaseModule<TInput, TOutput> {
  protected readonly name: string;
  protected readonly stage: PipelineStage;
  protected readonly client: ILLMClient;
  protected onProgress?: ProgressCallback;

  constructor(
    name: string,
    stage: PipelineStage,
    client: ILLMClient
  ) {
    this.name = name;
    this.stage = stage;
    this.client = client;
  }

  /**
   * Set progress callback
   */
  setProgressCallback(callback: ProgressCallback): void {
    this.onProgress = callback;
  }

  /**
   * Execute the module
   */
  async execute(input: TInput): Promise<ModuleResult<TOutput>> {
    const startTime = Date.now();

    try {
      // Report start
      this.reportProgress(0, `Starting ${this.name}...`);

      // Execute implementation
      const result = await this.process(input);

      // Report completion
      this.reportProgress(100, `${this.name} completed`);

      return {
        success: true,
        data: result,
        processingTime: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error(`${this.name} failed:`, error);

      return {
        success: false,
        error: errorMessage,
        processingTime: Date.now() - startTime,
      };
    }
  }

  /**
   * Abstract method to be implemented by subclasses
   */
  protected abstract process(input: TInput): Promise<TOutput>;

  /**
   * Call LLM with options
   */
  protected async callLLM(options: ChatOptions): Promise<ChatResponse> {
    console.log(`[${this.name}] Calling LLM...`);
    try {
      const response = await this.client.chat(options);
      console.log(`[${this.name}] LLM call successful, tokens used: ${response.usage?.total_tokens || 'N/A'}`);
      return response;
    } catch (error) {
      console.error(`[${this.name}] LLM call failed:`, error);
      if (error instanceof LLMClientError) {
        throw error;
      }
      throw new LLMClientError(
        `LLM call failed: ${error instanceof Error ? error.message : "Unknown error"}`,
        this.client.getProviderType(),
        "llm_call_error",
        false
      );
    }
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
      throw new Error(`Failed to parse LLM response as JSON: ${content.slice(0, 100)}...`);
    }
  }

  /**
   * Report progress
   */
  protected reportProgress(progress: number, message?: string, data?: unknown): void {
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
   * Get module name
   */
  getName(): string {
    return this.name;
  }

  /**
   * Get module stage
   */
  getStage(): PipelineStage {
    return this.stage;
  }
}

