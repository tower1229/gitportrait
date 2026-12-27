/**
 * Image Client Factory - Dependency Injection Version
 *
 * Creates Image clients based on configuration.
 * Supports Gemini (primary), OpenRouter, and AI Gateway fallbacks.
 *
 * Design Principles:
 * - Factory pattern for clean client creation
 * - No caching or singleton patterns - keep it simple
 * - All configuration via dependency injection
 * - Fallback support for high availability
 */

import type {
  IImageClient,
  ImageConfig,
  AIImageConfig,
  ImageBindings,
} from "./image-types";
import {
  ImageClientError,
  IMAGE_DEFAULT_CONFIG,
  IMAGE_PROVIDER_CONFIG,
} from "./image-types";
import { GeminiImageClient } from "./gemini-image";
import { OpenRouterImageClient } from "./openrouter-image";
import { AIGatewayImageClient } from "./aigateway-image";

/**
 * Image Client Factory
 *
 * Creates appropriate Image client based on provider configuration.
 *
 * Usage:
 * ```typescript
 * const config = ImageConfigFactory.createConfig(c.env);
 * const client = ImageClientFactory.create(config.image);
 * const result = await client.generateImage({ prompt: "..." });
 * ```
 */
export class ImageClientFactory {
  /**
   * Create an Image client from configuration
   *
   * @param config - Image configuration with provider and credentials
   * @returns IImageClient instance
   * @throws ImageClientError if provider is not supported
   */
  static create(config: ImageConfig): IImageClient {
    switch (config.provider) {
      case "gemini":
        return new GeminiImageClient(config);

      case "openrouter":
        return new OpenRouterImageClient(config);

      case "aigateway":
        return new AIGatewayImageClient(config);

      default:
        throw new ImageClientError(
          `Unsupported provider: ${config.provider}`,
          config.provider,
          "unsupported_provider",
          false
        );
    }
  }

  /**
   * Create primary client from AI Image config
   */
  static createPrimary(config: AIImageConfig): IImageClient {
    return this.create(config.image);
  }

  /**
   * Create first fallback client if available
   */
  static createFallback(config: AIImageConfig): IImageClient | null {
    const firstFallback = config.fallbackImages?.[0] ?? config.fallbackImage;
    if (!firstFallback) {
      return null;
    }
    return this.create(firstFallback);
  }

  /**
   * Create all configured fallback clients in priority order
   */
  static createFallbacks(config: AIImageConfig): IImageClient[] {
    const fallbackConfigs =
      config.fallbackImages && config.fallbackImages.length > 0
        ? config.fallbackImages
        : config.fallbackImage
          ? [config.fallbackImage]
          : [];
    return fallbackConfigs.map((cfg) => this.create(cfg));
  }

  /**
   * Execute with fallback support
   *
   * Tries primary client first, then each configured fallback in order.
   * Does NOT retry within the same provider (Fail Fast principle).
   *
   * @param config - AI Image configuration
   * @param operation - Async operation to execute with client
   * @returns Operation result
   * @throws ImageClientError if primary and all fallbacks fail
   */
  static async executeWithFallback<T>(
    config: AIImageConfig,
    operation: (client: IImageClient) => Promise<T>
  ): Promise<T> {
    const primary = this.createPrimary(config);

    try {
      return await operation(primary);
    } catch (primaryError) {
      console.error(
        `Primary image provider (${primary.getProviderType()}) failed:`,
        primaryError
      );

      const fallbacks = this.createFallbacks(config);
      if (fallbacks.length === 0) {
        throw primaryError;
      }

      for (const fallback of fallbacks) {
        console.log(
          `Attempting fallback image provider: ${fallback.getProviderType()}`
        );

        try {
          return await operation(fallback);
        } catch (fallbackError) {
          console.error(
            `Fallback image provider (${fallback.getProviderType()}) also failed:`,
            fallbackError
          );
        }
      }

      // Throw original error as it's likely more informative
      throw primaryError;
    }
  }

  /**
   * Check health of all configured providers
   */
  static async checkHealth(config: AIImageConfig): Promise<{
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

/**
 * Image Config Factory
 *
 * Creates AI Image configuration from Cloudflare Worker bindings.
 */
export class ImageConfigFactory {
  static timeoutMs(bindings: ImageBindings) {
    const configured = Number(bindings.IMAGE_GENERATION_TIMEOUT);
    return Number.isSafeInteger(configured) && configured > 0
      ? configured
      : IMAGE_DEFAULT_CONFIG.TIMEOUT;
  }

  /**
   * Create AIImageConfig from bindings
   *
   * Provider priority:
   * 1. Gemini (if GEMINI_API_KEY is set)
   * 2. OpenRouter (if OPENROUTER_API_KEY is set)
   * 3. AI Gateway (if AI_GATEWAY_API_KEY is set)
   *
   * All configured providers are preserved in priority order for chained fallback.
   *
   * @param bindings - Cloudflare Worker bindings
   * @returns AIImageConfig with primary and ordered fallbacks
   * @throws ImageClientError if no API key is configured
   */
  static createConfig(bindings: ImageBindings): AIImageConfig {
    const timeout = this.timeoutMs(bindings);

    const providers: ImageConfig[] = [];
    if (bindings.GEMINI_API_KEY) {
      providers.push({
        provider: "gemini",
        apiKey: bindings.GEMINI_API_KEY,
        model: bindings.IMAGE_MODEL || IMAGE_PROVIDER_CONFIG.gemini.defaultModel,
        timeout,
      });
    }
    if (bindings.OPENROUTER_API_KEY) {
      const appReferer = bindings.APP_URL?.trim() || undefined;
      providers.push({
        provider: "openrouter",
        apiKey: bindings.OPENROUTER_API_KEY,
        model:
          bindings.IMAGE_MODEL || IMAGE_PROVIDER_CONFIG.openrouter.defaultModel,
        timeout,
        ...(appReferer ? { appReferer } : {}),
      });
    }
    if (bindings.AI_GATEWAY_API_KEY) {
      providers.push({
        provider: "aigateway",
        apiKey: bindings.AI_GATEWAY_API_KEY,
        model:
          bindings.IMAGE_MODEL || IMAGE_PROVIDER_CONFIG.aigateway.defaultModel,
        timeout,
      });
    }

    if (providers.length === 0) {
      throw new ImageClientError(
        "No image generation API key configured. Set GEMINI_API_KEY, OPENROUTER_API_KEY, or AI_GATEWAY_API_KEY.",
        "gemini",
        "missing_api_key",
        false
      );
    }

    const [primary, ...fallbacks] = providers;

    console.log(
      `[ImageConfigFactory] Primary: ${primary.provider}, Fallbacks: ${
        fallbacks.length > 0
          ? fallbacks.map((p) => p.provider).join(" -> ")
          : "none"
      }`
    );

    return {
      image: primary,
      fallbackImage: fallbacks[0],
      fallbackImages: fallbacks.length > 0 ? fallbacks : undefined,
      defaultTimeout: timeout,
    };
  }
}

