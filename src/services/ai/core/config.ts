import { LLMProviderType } from "./clients/ILLMClient";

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
