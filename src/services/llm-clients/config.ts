/**
 * LLM Clients - Configuration Factory
 */

import type {
  AIBindings,
  AIBriefConfig,
  LLMConfig,
  LLMProviderType,
} from "./clients/types";
import { DEFAULT_CONFIG, LLMClientError } from "./clients/types";

export interface AIConfigValidation {
  isValid: boolean;
  provider: LLMProviderType | null;
  issues: string[];
  warnings: string[];
}

export class AIConfigFactory {
  static createConfig(bindings: AIBindings): AIBriefConfig {
    const validation = this.validate(bindings);

    if (!validation.isValid || !validation.provider) {
      throw new LLMClientError(
        `AI configuration invalid: ${validation.issues.join(", ")}. ` +
          "Please configure DEEPSEEK_API_KEY for text LLM.",
        "deepseek",
        "missing_api_key",
        false
      );
    }

    const primaryConfig = this.buildLLMConfig(bindings, validation.provider);

    return {
      llm: primaryConfig,
      fallbackLLM: undefined,
      defaultTimeout: DEFAULT_CONFIG.TIMEOUT,
      maxTokens: DEFAULT_CONFIG.MAX_TOKENS,
      temperature: DEFAULT_CONFIG.TEMPERATURE,
    };
  }

  static validate(bindings: AIBindings): AIConfigValidation {
    const issues: string[] = [];
    const warnings: string[] = [];
    let provider: LLMProviderType | null = null;

    const hasDeepSeek = !!bindings.DEEPSEEK_API_KEY;
    const hasOpenRouter = !!bindings.OPENROUTER_API_KEY;
    const hasAIGateway = !!bindings.AI_GATEWAY_API_KEY;

    const preferredProvider = (bindings.AI_BRIEF_PROVIDER ||
      "deepseek") as LLMProviderType;

    if (preferredProvider === "deepseek") {
      if (hasDeepSeek) {
        provider = "deepseek";
      } else {
        issues.push("DEEPSEEK_API_KEY is required when AI_BRIEF_PROVIDER=deepseek");
      }
    } else if (preferredProvider === "openrouter" && hasOpenRouter) {
      provider = "openrouter";
      warnings.push("OpenRouter text provider is legacy; production should use deepseek");
    } else if (preferredProvider === "aigateway" && hasAIGateway) {
      provider = "aigateway";
      warnings.push("AI Gateway text provider is legacy; production should use deepseek");
    } else if (hasDeepSeek) {
      provider = "deepseek";
    } else if (hasOpenRouter) {
      provider = "openrouter";
    } else if (hasAIGateway) {
      provider = "aigateway";
    }

    if (!provider) {
      issues.push(
        "No text LLM provider configured. Set DEEPSEEK_API_KEY (recommended)"
      );
    }

    return {
      isValid: issues.length === 0,
      provider,
      issues,
      warnings,
    };
  }

  private static buildLLMConfig(
    bindings: AIBindings,
    provider: LLMProviderType
  ): LLMConfig {
    if (provider === "deepseek") {
      return {
        provider: "deepseek",
        apiKey: bindings.DEEPSEEK_API_KEY!,
        model:
          bindings.AI_BRIEF_MODEL ||
          bindings.AI_MODEL_FLASH ||
          DEFAULT_CONFIG.DEEPSEEK_MODEL_FLASH,
        baseURL: DEFAULT_CONFIG.DEEPSEEK_BASE_URL,
        appName: DEFAULT_CONFIG.APP_NAME,
        timeout: DEFAULT_CONFIG.TIMEOUT,
      };
    }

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

    return {
      provider: "aigateway",
      apiKey: bindings.AI_GATEWAY_API_KEY!,
      model: bindings.AI_BRIEF_MODEL || DEFAULT_CONFIG.AIGATEWAY_MODEL,
      baseURL: DEFAULT_CONFIG.AIGATEWAY_BASE_URL,
      appName: DEFAULT_CONFIG.APP_NAME,
      timeout: DEFAULT_CONFIG.TIMEOUT,
    };
  }

  static getProviderStatus(bindings: AIBindings): {
    deepseek: { configured: boolean; keyPreview: string };
    openrouter: { configured: boolean; keyPreview: string };
    aigateway: { configured: boolean; keyPreview: string };
    imageGenerationAvailable: boolean;
    primary: LLMProviderType | null;
  } {
    const validation = this.validate(bindings);
    const imageGenerationAvailable =
      !!bindings.GEMINI_API_KEY ||
      !!bindings.OPENROUTER_API_KEY ||
      !!bindings.AI_GATEWAY_API_KEY;

    return {
      deepseek: {
        configured: !!bindings.DEEPSEEK_API_KEY,
        keyPreview: bindings.DEEPSEEK_API_KEY
          ? `${bindings.DEEPSEEK_API_KEY.slice(0, 8)}...`
          : "not set",
      },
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
      imageGenerationAvailable,
      primary: validation.provider,
    };
  }
}
