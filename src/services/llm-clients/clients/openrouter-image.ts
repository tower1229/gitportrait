/**
 * OpenRouter Image Client
 *
 * Implementation of IImageClient for OpenRouter provider.
 * Uses OpenAI-compatible API with Gemini models for image generation.
 *
 * Features:
 * - 300+ models available
 * - Smart routing
 * - No region restrictions
 */

import type {
  IImageClient,
  ImageConfig,
  ImageGenerationOptions,
  ImageGenerationResult,
  ImageProviderType,
  OpenAICompatibleImageResponse,
} from "./image-types";
import {
  ImageClientError,
  IMAGE_DEFAULT_CONFIG,
  IMAGE_PROVIDER_CONFIG,
} from "./image-types";

/**
 * OpenRouter Image Client
 *
 * Uses OpenRouter's OpenAI-compatible API for image generation.
 */
export class OpenRouterImageClient implements IImageClient {
  private readonly config: ImageConfig;
  private readonly model: string;
  private readonly timeout: number;
  private readonly baseURL: string;

  constructor(config: ImageConfig) {
    if (!config.apiKey) {
      throw new ImageClientError(
        "API key is required for OpenRouter provider",
        "openrouter",
        "missing_api_key",
        false
      );
    }

    this.config = config;
    this.model = config.model || IMAGE_PROVIDER_CONFIG.openrouter.defaultModel;
    this.timeout = config.timeout || IMAGE_DEFAULT_CONFIG.TIMEOUT;
    this.baseURL = config.baseURL || IMAGE_PROVIDER_CONFIG.openrouter.baseURL;
  }

  /**
   * Get the provider type
   */
  getProviderType(): ImageProviderType {
    return "openrouter";
  }

  /**
   * Generate an image from a text prompt
   */
  async generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult> {
    const { prompt, aspectRatio = "1:1" } = options;

    console.log(
      `[OpenRouterImageClient] Generating image with model: ${this.model}`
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
        "HTTP-Referer": IMAGE_DEFAULT_CONFIG.APP_REFERER,
        "X-Title": IMAGE_DEFAULT_CONFIG.APP_NAME,
      };

      console.log(`[OpenRouterImageClient] Sending request to ${url}`);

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
          `[OpenRouterImageClient] API error: ${response.status} - ${errorText}`
        );

        throw new ImageClientError(
          `OpenRouter API error: ${response.status}`,
          "openrouter",
          "api_error",
          response.status >= 500 || response.status === 429,
          response.status
        );
      }

      const data: OpenAICompatibleImageResponse = await response.json();

      // Check for API-level errors
      if (data.error) {
        throw new ImageClientError(
          data.error.message,
          "openrouter",
          data.error.code || "api_error",
          false
        );
      }

      // Extract image from response
      const imageData = this.extractImageFromResponse(data);

      if (!imageData) {
        console.error(
          "[OpenRouterImageClient] No image in response:",
          JSON.stringify(data, null, 2)
        );
        throw new ImageClientError(
          "No image generated in response",
          "openrouter",
          "no_image_in_response",
          true
        );
      }

      console.log(
        `[OpenRouterImageClient] Image generated successfully, mime type: ${imageData.mimeType}`
      );

      return imageData;
    } catch (error) {
      if (error instanceof ImageClientError) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new ImageClientError(
          "Image generation timed out",
          "openrouter",
          "timeout",
          true
        );
      }

      console.error("[OpenRouterImageClient] Unexpected error:", error);
      throw new ImageClientError(
        error instanceof Error ? error.message : "Unknown error",
        "openrouter",
        "unknown_error",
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
   *
   * Supports multiple response formats:
   * 1. message.images array (legacy format)
   * 2. message.content array with image_url objects (multimodal format)
   */
  private extractImageFromResponse(
    response: OpenAICompatibleImageResponse
  ): ImageGenerationResult | null {
    if (!response.choices || response.choices.length === 0) {
      return null;
    }

    const message = response.choices[0].message;
    if (!message) {
      return null;
    }

    // Try format 1: message.images array (legacy)
    if (message.images && message.images.length > 0) {
      const imageUrl = message.images[0].image_url?.url;
      if (imageUrl) {
        return this.parseImageUrl(imageUrl);
      }
    }

    // Try format 2: message.content array (multimodal)
    if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (part.type === "image_url" && part.image_url?.url) {
          const result = this.parseImageUrl(part.image_url.url);
          if (result) {
            return result;
          }
        }
      }
    }

    return null;
  }

  /**
   * Parse image URL (data URL format: data:image/png;base64,<data>)
   */
  private parseImageUrl(imageUrl: string): ImageGenerationResult | null {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      console.error(
        "[OpenRouterImageClient] Invalid image URL format:",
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

