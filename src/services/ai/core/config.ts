import { LLMProviderType } from "./clients/ILLMClient";

/**
 * @deprecated LEGACY CODE - Will be completely rewritten in PRD-05 (AI Brief)
 *
 * WARNING: This file uses process.env which is NOT available in Cloudflare Workers runtime.
 * The entire AI service layer will be rebuilt with proper dependency injection using
 * Hono context (c.env) for configuration.
 *
 * DO NOT USE this file for new development. See PRD-00 Infrastructure Standards.
 *
 * TODO(PRD-05): Replace with new AI provider system that receives config via dependency injection
 */

/**
 * Centralized configuration service for AI core.
 * Abstraction layer for environment variables and default settings.
 */

export const AIConfig = {
  /**
   * Get API Key for a specific provider.
   * Abstracts away the specific environment variable names.
   */
  getApiKey(provider: LLMProviderType): string | undefined {
    switch (provider) {
      case "doubao":
        return process.env.DOUBAO_API_KEY;
      case "openrouter":
        return process.env.OPENROUTER_API_KEY;
      case "aigateway":
        return process.env.AI_GATEWAY_API_KEY;
      default:
        return undefined;
    }
  },

  /**
   * Get the default provider for the system.
   * This should be used instead of hardcoding "doubao".
   */
  getDefaultProvider(): LLMProviderType {
    return "doubao";
  },

  /**
   * Get the environment variable name for a provider (for error messages).
   */
  getEnvKeyName(provider: LLMProviderType): string {
    switch (provider) {
      case "doubao":
        return "DOUBAO_API_KEY";
      case "openrouter":
        return "OPENROUTER_API_KEY";
      case "aigateway":
        return "AI_GATEWAY_API_KEY";
      default:
        return "UNKNOWN_API_KEY";
    }
  },
};
