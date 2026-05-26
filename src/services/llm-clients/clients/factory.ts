/**
 * LLM Client Factory - Dependency Injection Version
 *
 * Creates LLM clients based on configuration.
 * Supports OpenRouter (primary) and AI Gateway (fallback).
 *
 * Design Principles:
 * - Factory pattern for clean client creation
 * - No caching or singleton patterns - keep it simple
 * - All configuration via dependency injection
 */

import type { ILLMClient, LLMConfig, AIBriefConfig } from "./types";
import { LLMClientError } from "./types";
import { DeepSeekClient } from "./deepseek";
import { OpenRouterClient } from "./openrouter";
import { AIGatewayClient } from "./aigateway";

/**
 * LLM Client Factory
 *
 * Creates appropriate LLM client based on provider configuration.
 *
 * Usage:
 * ```typescript
 * const config = AIConfigFactory.createConfig(c.env);
 * const client = LLMClientFactory.create(config.llm);
 * const response = await client.chat({ messages: [...] });
 * ```
 */
export class LLMClientFactory {
  /**
   * Create an LLM client from configuration
   *
   * @param config - LLM configuration with provider and credentials
   * @returns ILLMClient instance
   * @throws LLMClientError if provider is not supported
   */
  static create(config: LLMConfig): ILLMClient {
    switch (config.provider) {
      case "deepseek":
        return new DeepSeekClient(config);

      case "openrouter":
        return new OpenRouterClient(config);

      case "aigateway":
        return new AIGatewayClient(config);

      default:
        throw new LLMClientError(
          `Unsupported provider: ${config.provider}`,
          config.provider,
          "unsupported_provider",
          false
        );
    }
  }

  /**
   * Create primary client from AI Brief config
   */
  static createPrimary(config: AIBriefConfig): ILLMClient {
    return this.create(config.llm);
  }

  /**
   * Create fallback client if available
   */
  static createFallback(config: AIBriefConfig): ILLMClient | null {
    if (!config.fallbackLLM) {
      return null;
    }
    return this.create(config.fallbackLLM);
  }

  /**
   * Execute with fallback support
   *
   * Tries primary client first, falls back to secondary on failure.
   * Does NOT retry within the same provider (Fail Fast principle).
   *
   * @param config - AI Brief configuration
   * @param operation - Async operation to execute with client
   * @returns Operation result
   * @throws LLMClientError if both primary and fallback fail
   */
  static async executeWithFallback<T>(
    config: AIBriefConfig,
    operation: (client: ILLMClient) => Promise<T>
  ): Promise<T> {
    const primary = this.createPrimary(config);

    try {
      return await operation(primary);
    } catch (primaryError) {
      // Log primary failure
      console.error(
        `Primary provider (${primary.getProviderType()}) failed:`,
        primaryError
      );

      // Try fallback if available
      const fallback = this.createFallback(config);
      if (!fallback) {
        throw primaryError;
      }

      console.log(`Attempting fallback provider: ${fallback.getProviderType()}`);

      try {
        return await operation(fallback);
      } catch (fallbackError) {
        console.error(
          `Fallback provider (${fallback.getProviderType()}) also failed:`,
          fallbackError
        );

        // Throw original error as it's likely more informative
        throw primaryError;
      }
    }
  }

  /**
   * Check health of all configured providers
   */
  static async checkHealth(config: AIBriefConfig): Promise<{
    primary: { provider: string; healthy: boolean };
    fallback: { provider: string; healthy: boolean } | null;
  }> {
    const primary = this.createPrimary(config);
    const primaryHealth = await primary.healthCheck();

    const fallback = this.createFallback(config);
    let fallbackResult = null;

    if (fallback) {
      const fallbackHealth = await fallback.healthCheck();
      fallbackResult = {
        provider: fallback.getProviderType(),
        healthy: fallbackHealth,
      };
    }

    return {
      primary: {
        provider: primary.getProviderType(),
        healthy: primaryHealth,
      },
      fallback: fallbackResult,
    };
  }
}

