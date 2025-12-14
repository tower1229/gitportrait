/**
 * Image Client Factory - Dependency Injection Version
 *
 * Creates Image clients based on configuration.
 * Supports OpenRouter (primary) and AI Gateway (fallback).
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
   * Create fallback client if available
   */
  static createFallback(config: AIImageConfig): IImageClient | null {
    if (!config.fallbackImage) {
      return null;
    }
    return this.create(config.fallbackImage);
  }

  /**
   * Execute with fallback support
   *
   * Tries primary client first, falls back to secondary on failure.
   * Does NOT retry within the same provider (Fail Fast principle).
   *
   * @param config - AI Image configuration
   * @param operation - Async operation to execute with client
   * @returns Operation result
   * @throws ImageClientError if both primary and fallback fail
   */
  static async executeWithFallback<T>(
    config: AIImageConfig,
    operation: (client: IImageClient) => Promise<T>
  ): Promise<T> {
    const primary = this.createPrimary(config);

    try {
      return await operation(primary);
    } catch (primaryError) {
      // Log primary failure
      console.error(
        `Primary image provider (${primary.getProviderType()}) failed:`,
        primaryError
      );

      // Try fallback if available
      const fallback = this.createFallback(config);
      if (!fallback) {
        throw primaryError;
      }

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

        // Throw original error as it's likely more informative
        throw primaryError;
      }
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
  /**
   * Create AIImageConfig from bindings
   *
   * Provider priority:
   * 1. OpenRouter (if OPENROUTER_API_KEY is set) - primary
   * 2. AI Gateway (if AI_GATEWAY_API_KEY is set) - fallback or primary if no OpenRouter
   *
   * @param bindings - Cloudflare Worker bindings
   * @returns AIImageConfig with primary and optional fallback
   * @throws ImageClientError if no API key is configured
   */
  static createConfig(bindings: ImageBindings): AIImageConfig {
    const timeout = bindings.IMAGE_GENERATION_TIMEOUT
      ? parseInt(bindings.IMAGE_GENERATION_TIMEOUT, 10)
      : IMAGE_DEFAULT_CONFIG.TIMEOUT;

    const hasOpenRouter = !!bindings.OPENROUTER_API_KEY;
    const hasAIGateway = !!bindings.AI_GATEWAY_API_KEY;

    if (!hasOpenRouter && !hasAIGateway) {
      throw new ImageClientError(
        "No image generation API key configured. Set OPENROUTER_API_KEY or AI_GATEWAY_API_KEY.",
        "openrouter",
        "missing_api_key",
        false
      );
    }

    // Primary: OpenRouter if available, otherwise AI Gateway
    const primary: ImageConfig = hasOpenRouter
      ? {
          provider: "openrouter",
          apiKey: bindings.OPENROUTER_API_KEY!,
          model:
            bindings.IMAGE_MODEL || IMAGE_PROVIDER_CONFIG.openrouter.defaultModel,
          timeout,
        }
      : {
          provider: "aigateway",
          apiKey: bindings.AI_GATEWAY_API_KEY!,
          model:
            bindings.IMAGE_MODEL || IMAGE_PROVIDER_CONFIG.aigateway.defaultModel,
          timeout,
        };

    // Fallback: AI Gateway if OpenRouter is primary and AI Gateway is available
    const fallback: ImageConfig | undefined =
      hasOpenRouter && hasAIGateway
        ? {
            provider: "aigateway",
            apiKey: bindings.AI_GATEWAY_API_KEY!,
            model:
              bindings.IMAGE_MODEL ||
              IMAGE_PROVIDER_CONFIG.aigateway.defaultModel,
            timeout,
          }
        : undefined;

    console.log(
      `[ImageConfigFactory] Primary: ${primary.provider}, Fallback: ${fallback?.provider || "none"}`
    );

    return {
      image: primary,
      fallbackImage: fallback,
      defaultTimeout: timeout,
    };
  }
}

// =================================================================
// Legacy Compatibility
// =================================================================

/**
 * Legacy factory function for backwards compatibility
 *
 * @deprecated Use ImageClientFactory.create() or ImageConfigFactory.createConfig() instead
 */
export function createImageClient(bindings: ImageBindings): IImageClient {
  const config = ImageConfigFactory.createConfig(bindings);
  return ImageClientFactory.createPrimary(config);
}

