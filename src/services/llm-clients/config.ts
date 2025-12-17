/**
 * LLM Clients - Configuration Factory
 *
 * Converts Cloudflare Worker bindings (c.env) to LLM configuration.
 * All configuration is injected via dependency injection - NO process.env.
 *
 * Design Principles:
 * - Convention over Configuration: sensible defaults for all options
 * - Fail Fast: explicit validation with clear error messages
 * - Type Safety: strict TypeScript types throughout
 */

import type {
  AIBindings,
  AIBriefConfig,
  LLMConfig,
  LLMProviderType,
} from "./clients/types";
import { DEFAULT_CONFIG, LLMClientError } from "./clients/types";

/**
 * Validation result for AI configuration
 */
export interface AIConfigValidation {
  isValid: boolean;
  provider: LLMProviderType | null;
  issues: string[];
  warnings: string[];
}

/**
 * AIConfigFactory - Creates LLM configuration from Worker bindings
 *
 * Usage:
 * ```typescript
 * // In Hono route handler
 * app.get("/api/ai/brief/status", async (c) => {
 *   const config = AIConfigFactory.createConfig(c.env);
 *   const client = LLMClientFactory.create(config);
 *   // ...
 * });
 * ```
 */
export class AIConfigFactory {
  /**
   * Create AI Brief configuration from Cloudflare bindings
   *
   * @param bindings - Cloudflare Worker environment bindings (c.env)
   * @returns Complete AI Brief configuration
   * @throws LLMClientError if no valid provider is configured
   */
  static createConfig(bindings: AIBindings): AIBriefConfig {
    // Validate and determine primary provider
    const validation = this.validate(bindings);

    if (!validation.isValid || !validation.provider) {
      throw new LLMClientError(
        `AI configuration invalid: ${validation.issues.join(", ")}. ` +
          "Please configure OPENROUTER_API_KEY or AI_GATEWAY_API_KEY in your environment.",
        "openrouter",
        "missing_api_key",
        false
      );
    }

    // Build primary LLM config
    const primaryConfig = this.buildLLMConfig(bindings, validation.provider);

    // Check for fallback provider
    let fallbackConfig: LLMConfig | undefined;
    const fallbackProvider = this.getFallbackProvider(
      bindings,
      validation.provider
    );
    if (fallbackProvider) {
      fallbackConfig = this.buildLLMConfig(bindings, fallbackProvider);
    }

    return {
      llm: primaryConfig,
      fallbackLLM: fallbackConfig,
      defaultTimeout: DEFAULT_CONFIG.TIMEOUT,
      maxTokens: DEFAULT_CONFIG.MAX_TOKENS,
      temperature: DEFAULT_CONFIG.TEMPERATURE,
    };
  }

  /**
   * Validate AI bindings and determine available providers
   */
  static validate(bindings: AIBindings): AIConfigValidation {
    const issues: string[] = [];
    const warnings: string[] = [];
    let provider: LLMProviderType | null = null;

    // Check OpenRouter
    const hasOpenRouter = !!bindings.OPENROUTER_API_KEY;
    if (hasOpenRouter) {
      const key = bindings.OPENROUTER_API_KEY!;
      if (!key.startsWith("sk-or-")) {
        warnings.push(
          "OPENROUTER_API_KEY format may be invalid (expected sk-or-* prefix)"
        );
      }
    }

    // Check AI Gateway
    const hasAIGateway = !!bindings.AI_GATEWAY_API_KEY;
    if (hasAIGateway) {
      const key = bindings.AI_GATEWAY_API_KEY!;
      if (key.length < 10) {
        warnings.push("AI_GATEWAY_API_KEY appears too short");
      }
    }

    // Determine primary provider based on preference or availability
    const preferredProvider = bindings.AI_BRIEF_PROVIDER as
      | LLMProviderType
      | undefined;

    if (preferredProvider === "openrouter" && hasOpenRouter) {
      provider = "openrouter";
    } else if (preferredProvider === "aigateway" && hasAIGateway) {
      provider = "aigateway";
    } else if (hasOpenRouter) {
      // Default to OpenRouter if available
      provider = "openrouter";
    } else if (hasAIGateway) {
      provider = "aigateway";
    }

    // Check if we have at least one provider
    if (!provider) {
      issues.push(
        "No AI provider configured. Set OPENROUTER_API_KEY or AI_GATEWAY_API_KEY"
      );
    }

    return {
      isValid: issues.length === 0,
      provider,
      issues,
      warnings,
    };
  }

  /**
   * Build LLM configuration for a specific provider
   */
  private static buildLLMConfig(
    bindings: AIBindings,
    provider: LLMProviderType
  ): LLMConfig {
    if (provider === "openrouter") {
      return {
        provider: "openrouter",
        apiKey: bindings.OPENROUTER_API_KEY!,
        model: bindings.AI_BRIEF_MODEL || DEFAULT_CONFIG.OPENROUTER_MODEL,
        baseURL: DEFAULT_CONFIG.OPENROUTER_BASE_URL,
        appName: DEFAULT_CONFIG.APP_NAME,
        timeout: DEFAULT_CONFIG.TIMEOUT,
      };
    }

    // AI Gateway
    return {
      provider: "aigateway",
      apiKey: bindings.AI_GATEWAY_API_KEY!,
      model: bindings.AI_BRIEF_MODEL || DEFAULT_CONFIG.AIGATEWAY_MODEL,
      baseURL: DEFAULT_CONFIG.AIGATEWAY_BASE_URL,
      appName: DEFAULT_CONFIG.APP_NAME,
      timeout: DEFAULT_CONFIG.TIMEOUT,
    };
  }

  /**
   * Get fallback provider if available
   */
  private static getFallbackProvider(
    bindings: AIBindings,
    primary: LLMProviderType
  ): LLMProviderType | null {
    if (primary === "openrouter" && bindings.AI_GATEWAY_API_KEY) {
      return "aigateway";
    }
    if (primary === "aigateway" && bindings.OPENROUTER_API_KEY) {
      return "openrouter";
    }
    return null;
  }

  /**
   * Get human-readable provider status
   */
  static getProviderStatus(bindings: AIBindings): {
    openrouter: { configured: boolean; keyPreview: string };
    aigateway: { configured: boolean; keyPreview: string };
    primary: LLMProviderType | null;
  } {
    const validation = this.validate(bindings);

    return {
      openrouter: {
        configured: !!bindings.OPENROUTER_API_KEY,
        keyPreview: bindings.OPENROUTER_API_KEY
          ? `${bindings.OPENROUTER_API_KEY.slice(0, 8)}...`
          : "not set",
      },
      aigateway: {
        configured: !!bindings.AI_GATEWAY_API_KEY,
        keyPreview: bindings.AI_GATEWAY_API_KEY
          ? `${bindings.AI_GATEWAY_API_KEY.slice(0, 8)}...`
          : "not set",
      },
      primary: validation.provider,
    };
  }
}

