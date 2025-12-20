/**
 * AI Image Generation Client
 *
 * Supports multiple providers for AI portrait generation via OpenAI-compatible API:
 * - OpenRouter (primary): 300+ models, smart routing, no region restrictions
 * - AI Gateway (fallback): Vercel AI Gateway, no region restrictions
 *
 * Both providers use the Gemini 3 Pro Image Preview model for image generation.
 *
 * Design Principles:
 * - All configuration via c.env (Hono bindings) - NO process.env
 * - Dependency injection for all external dependencies
 * - Fail fast with explicit error handling
 * - Provider auto-selection based on available API keys
 */

// =================================================================
// Types
// =================================================================

/**
 * Image provider types
 */
export type ImageProviderType = "openrouter" | "aigateway";

/**
 * Image generation configuration
 */
export interface ImageClientConfig {
  provider: ImageProviderType;
  apiKey: string;
  model?: string;
  timeout?: number;
  baseURL?: string;
}

/**
 * Image generation options
 */
export interface ImageGenerationOptions {
  prompt: string;
  aspectRatio?: "1:1" | "16:9" | "9:16";
}

/**
 * Image generation result
 */
export interface ImageGenerationResult {
  base64: string;
  mimeType: string;
}

/**
 * OpenAI-compatible response structure (OpenRouter/AI Gateway)
 */
interface OpenAICompatibleResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string;
      images?: Array<{
        image_url?: {
          url?: string;
        };
      }>;
    };
    finish_reason?: string;
  }>;
  error?: {
    message: string;
    type?: string;
    code?: string;
  };
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_TIMEOUT = 60000; // 60 seconds for image generation

/** Provider-specific configurations */
const PROVIDER_CONFIG = {
  openrouter: {
    baseURL: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-3-pro-image-preview",
  },
  aigateway: {
    baseURL: "https://ai-gateway.vercel.sh/v1",
    defaultModel: "google/gemini-3-pro-image-preview",
  },
} as const;

// =================================================================
// Error Classes
// =================================================================

export class ImageGenerationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode?: number,
    public readonly retryable: boolean = false
  ) {
    super(message);
    this.name = "ImageGenerationError";
  }
}

// Keep legacy alias for backwards compatibility
export { ImageGenerationError as GeminiImageError };

// =================================================================
// Client Implementation
// =================================================================

/**
 * AI Image Generation Client
 *
 * Uses OpenAI-compatible API (OpenRouter/AI Gateway) with Gemini models.
 *
 * Usage:
 * ```typescript
 * const client = createImageClient({
 *   OPENROUTER_API_KEY: c.env.OPENROUTER_API_KEY,
 *   AI_GATEWAY_API_KEY: c.env.AI_GATEWAY_API_KEY,
 * });
 * const result = await client.generateImage({ prompt: "A movie poster..." });
 * // result.base64 contains the image data
 * // result.mimeType is "image/png"
 * ```
 */
export class ImageClient {
  private readonly config: ImageClientConfig;
  private readonly model: string;
  private readonly timeout: number;
  private readonly baseURL: string;

  constructor(config: ImageClientConfig) {
    if (!config.apiKey) {
      throw new ImageGenerationError(
        `API key is required for provider: ${config.provider}`,
        "missing_api_key",
        undefined,
        false
      );
    }

    this.config = config;
    this.model = config.model || PROVIDER_CONFIG[config.provider].defaultModel;
    this.timeout = config.timeout || DEFAULT_TIMEOUT;
    this.baseURL = config.baseURL || PROVIDER_CONFIG[config.provider].baseURL;
  }

  /**
   * Get the current provider type
   */
  getProviderType(): ImageProviderType {
    return this.config.provider;
  }

  /**
   * Generate an image from a text prompt
   *
   * @param options - Image generation options
   * @returns Generated image as base64 with mime type
   * @throws ImageGenerationError on failure
   */
  async generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult> {
    const { prompt, aspectRatio = "1:1" } = options;

    console.log(
      `[ImageClient] Generating image with provider: ${this.config.provider}, model: ${this.model}`
    );

    const enhancedPrompt = this.enhancePrompt(prompt, aspectRatio);
    const url = `${this.baseURL}/chat/completions`;

    const requestBody = {
      model: this.model,
      messages: [
        {
          role: "user",
          content: enhancedPrompt,
        },
      ],
      modalities: ["image", "text"],
      image_config: {
        aspect_ratio: aspectRatio,
      },
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json",
      };

      // Add OpenRouter-specific headers
      if (this.config.provider === "openrouter") {
        headers["HTTP-Referer"] = "https://gitportrait.refined-x.workers.dev";
        headers["X-Title"] = "GitPortrait";
      }

      console.log(`[ImageClient] Sending request to ${url}`);

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          `[ImageClient] API error: ${response.status} - ${errorText}`
        );

        throw new ImageGenerationError(
          `${this.config.provider} API error: ${response.status}`,
          "api_error",
          response.status,
          response.status >= 500 || response.status === 429
        );
      }

      const data: OpenAICompatibleResponse = await response.json();

      // Check for API-level errors
      if (data.error) {
        throw new ImageGenerationError(
          data.error.message,
          data.error.code || "api_error",
          undefined,
          false
        );
      }

      // Extract image from response
      const imageData = this.extractImageFromResponse(data);

      if (!imageData) {
        console.error(
          "[ImageClient] No image in response:",
          JSON.stringify(data, null, 2)
        );
        throw new ImageGenerationError(
          "No image generated in response",
          "no_image_in_response",
          undefined,
          true
        );
      }

      console.log(
        `[ImageClient] Image generated successfully via ${this.config.provider}, mime type: ${imageData.mimeType}`
      );

      return imageData;
    } catch (error) {
      if (error instanceof ImageGenerationError) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new ImageGenerationError(
          "Image generation timed out",
          "timeout",
          undefined,
          true
        );
      }

      console.error("[ImageClient] Unexpected error:", error);
      throw new ImageGenerationError(
        error instanceof Error ? error.message : "Unknown error",
        "unknown_error",
        undefined,
        false
      );
    }
  }

  /**
   * Health check - verify API key is configured
   */
  async healthCheck(): Promise<boolean> {
    return !!this.config.apiKey;
  }

  /**
   * Enhance prompt with style constraints for movie poster v1
   */
  private enhancePrompt(prompt: string, aspectRatio: string): string {
    // Add movie poster style constraints (PRD-06 requirement: movie_poster_v1)
    const styleConstraints = [
      "Cinematic movie poster style",
      "Dramatic lighting with strong contrast",
      "Professional quality composition",
      "Clear focal point with dramatic presence",
      "High-end production value aesthetic",
      `${aspectRatio} aspect ratio`,
    ].join(". ");

    return `${prompt}. ${styleConstraints}`;
  }

  /**
   * Extract image data from OpenAI-compatible response
   */
  private extractImageFromResponse(
    response: OpenAICompatibleResponse
  ): ImageGenerationResult | null {
    if (!response.choices || response.choices.length === 0) {
      return null;
    }

    const message = response.choices[0].message;
    if (!message?.images || message.images.length === 0) {
      return null;
    }

    // Get the first image
    const imageUrl = message.images[0].image_url?.url;
    if (!imageUrl) {
      return null;
    }

    // Parse data URL: data:image/png;base64,<data>
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      console.error(
        "[ImageClient] Invalid image URL format:",
        imageUrl.substring(0, 50)
      );
      return null;
    }

    return {
      mimeType: match[1],
      base64: match[2],
    };
  }
}

// Keep legacy alias for backwards compatibility
export { ImageClient as GeminiImageClient };

// =================================================================
// Factory Function
// =================================================================

/**
 * Bindings for creating ImageClient
 */
export interface ImageClientBindings {
  OPENROUTER_API_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
}

/**
 * Factory function to create ImageClient from Hono bindings
 *
 * Provider selection priority:
 * 1. OpenRouter (if OPENROUTER_API_KEY is set) - recommended
 * 2. AI Gateway (if AI_GATEWAY_API_KEY is set) - fallback
 *
 * @param bindings - Cloudflare Worker bindings
 * @returns ImageClient instance
 * @throws ImageGenerationError if no API key is configured
 */
export function createImageClient(bindings: ImageClientBindings): ImageClient {
  const timeout = bindings.IMAGE_GENERATION_TIMEOUT
    ? parseInt(bindings.IMAGE_GENERATION_TIMEOUT, 10)
    : undefined;

  // Priority 1: OpenRouter
  if (bindings.OPENROUTER_API_KEY) {
    console.log("[ImageClient] Using OpenRouter provider for image generation");
    return new ImageClient({
      provider: "openrouter",
      apiKey: bindings.OPENROUTER_API_KEY,
      model: bindings.IMAGE_MODEL || PROVIDER_CONFIG.openrouter.defaultModel,
      timeout,
    });
  }

  // Priority 2: AI Gateway
  if (bindings.AI_GATEWAY_API_KEY) {
    console.log(
      "[ImageClient] Using AI Gateway provider for image generation"
    );
    return new ImageClient({
      provider: "aigateway",
      apiKey: bindings.AI_GATEWAY_API_KEY,
      model: bindings.IMAGE_MODEL || PROVIDER_CONFIG.aigateway.defaultModel,
      timeout,
    });
  }

  // No API key configured
  throw new ImageGenerationError(
    "No image generation API key configured. Set OPENROUTER_API_KEY or AI_GATEWAY_API_KEY.",
    "missing_api_key",
    undefined,
    false
  );
}

// Keep legacy alias for backwards compatibility
export { createImageClient as createGeminiImageClient };
