/**
 * Shared base client for OpenAI-compatible multimodal image generation providers
 * (OpenRouter and Vercel AI Gateway).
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
import { normalizeSafeImageMimeType } from "@/shared/utils/image-url";

export interface OpenAICompatibleProviderMeta {
  provider: "openrouter" | "aigateway";
  displayName: string;
  logPrefix: string;
}

export class OpenAICompatibleImageClient implements IImageClient {
  protected readonly config: ImageConfig;
  protected readonly model: string;
  protected readonly timeout: number;
  protected readonly baseURL: string;
  private readonly meta: OpenAICompatibleProviderMeta;

  constructor(config: ImageConfig, meta: OpenAICompatibleProviderMeta) {
    if (!config.apiKey) {
      throw new ImageClientError(
        `API key is required for ${meta.displayName} provider`,
        meta.provider,
        "missing_api_key",
        false
      );
    }

    const defaults = IMAGE_PROVIDER_CONFIG[meta.provider];
    this.config = config;
    this.meta = meta;
    this.model = config.model || defaults.defaultModel;
    this.timeout = config.timeout || IMAGE_DEFAULT_CONFIG.TIMEOUT;
    this.baseURL = config.baseURL || defaults.baseURL;
  }

  getProviderType(): ImageProviderType {
    return this.meta.provider;
  }

  protected getExtraHeaders(): Record<string, string> {
    return {};
  }

  async generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult> {
    const { prompt, aspectRatio = "1:1" } = options;
    const { provider, displayName, logPrefix } = this.meta;

    console.log(`[${logPrefix}] Generating image with model: ${this.model}`);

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

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json",
        ...this.getExtraHeaders(),
      };

      console.log(`[${logPrefix}] Sending request to ${url}`);

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          `[${logPrefix}] API error: ${response.status} - ${errorText}`
        );

        throw new ImageClientError(
          `${displayName} API error: ${response.status}`,
          provider,
          "api_error",
          response.status >= 500 || response.status === 429,
          response.status
        );
      }

      const data: OpenAICompatibleImageResponse = await response.json();

      if (data.error) {
        throw new ImageClientError(
          data.error.message,
          provider,
          data.error.code || "api_error",
          false
        );
      }

      const imageData = this.extractImageFromResponse(data);

      if (!imageData) {
        console.error(
          `[${logPrefix}] No image in response:`,
          JSON.stringify(data, null, 2)
        );
        throw new ImageClientError(
          "No image generated in response",
          provider,
          "no_image_in_response",
          true
        );
      }

      console.log(
        `[${logPrefix}] Image generated successfully, mime type: ${imageData.mimeType}`
      );

      return imageData;
    } catch (error) {
      if (error instanceof ImageClientError) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new ImageClientError(
          "Image generation timed out",
          provider,
          "timeout",
          true
        );
      }

      console.error(`[${logPrefix}] Unexpected error:`, error);
      throw new ImageClientError(
        error instanceof Error ? error.message : "Unknown error",
        provider,
        "unknown_error",
        false
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async healthCheck(): Promise<boolean> {
    return !!this.config.apiKey;
  }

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

    // Format 1: message.images array (legacy)
    if (message.images && message.images.length > 0) {
      const imageUrl = message.images[0].image_url?.url;
      if (imageUrl) {
        return this.parseImageUrl(imageUrl);
      }
    }

    // Format 2: message.content array (multimodal)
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

  private parseImageUrl(imageUrl: string): ImageGenerationResult | null {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      console.error(
        `[${this.meta.logPrefix}] Invalid image URL format:`,
        imageUrl.substring(0, 50)
      );
      return null;
    }

    const mimeType = normalizeSafeImageMimeType(match[1]);
    if (!mimeType) {
      console.error(
        `[${this.meta.logPrefix}] Unsupported image MIME type:`,
        match[1]
      );
      return null;
    }

    return {
      mimeType,
      base64: match[2],
    };
  }
}
