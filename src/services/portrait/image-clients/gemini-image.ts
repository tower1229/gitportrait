/**
 * Google Gemini Native Image Client
 *
 * Calls Google Generative Language API directly using GEMINI_API_KEY
 * with Gemini native image generation models (default: gemini-3.1-flash-image-preview).
 */

import type {
  IImageClient,
  ImageConfig,
  ImageGenerationOptions,
  ImageGenerationResult,
  ImageProviderType,
} from "./image-types";
import {
  ImageClientError,
  IMAGE_DEFAULT_CONFIG,
  IMAGE_PROVIDER_CONFIG,
} from "./image-types";
import { normalizeSafeImageMimeType } from "@/shared/utils/image-url";

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function normalizeGeminiModel(model: string): string {
  return model.replace(/^models\//, "").replace(/^google\//, "");
}

export class GeminiImageClient implements IImageClient {
  private readonly config: ImageConfig;
  private readonly model: string;
  private readonly timeout: number;
  private readonly baseURL: string;

  constructor(config: ImageConfig) {
    if (!config.apiKey) {
      throw new ImageClientError(
        "API key is required for Gemini provider",
        "gemini",
        "missing_api_key",
        false
      );
    }

    this.config = config;
    this.model = normalizeGeminiModel(
      config.model || IMAGE_PROVIDER_CONFIG.gemini.defaultModel
    );
    this.timeout = config.timeout || IMAGE_DEFAULT_CONFIG.TIMEOUT;
    this.baseURL = config.baseURL || IMAGE_PROVIDER_CONFIG.gemini.baseURL;
  }

  getProviderType(): ImageProviderType {
    return "gemini";
  }

  async generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult> {
    const { prompt, aspectRatio = "1:1" } = options;
    const url = `${this.baseURL}/models/${encodeURIComponent(this.model)}:generateContent`;

    console.log(`[GeminiImageClient] Generating image with model: ${this.model}`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.config.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"],
            imageConfig: {
              aspectRatio,
            },
          },
        }),
        signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal,
      });

      if (!response.ok) {
        const errorText = (await response.text()).slice(0, 300);
        console.error(
          `[GeminiImageClient] API error: ${response.status} - ${errorText}`
        );
        throw new ImageClientError(
          `Gemini Image API error: ${response.status}`,
          "gemini",
          "api_error",
          response.status >= 500 || response.status === 429,
          response.status
        );
      }

      const data = (await response.json()) as GeminiGenerateContentResponse;
      if (data.error) {
        throw new ImageClientError(
          data.error.message || "Gemini API error",
          "gemini",
          data.error.status || "api_error",
          false,
          data.error.code
        );
      }

      const parts = data.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((part) => part.inlineData?.data);
      if (!imgPart?.inlineData?.data) {
        throw new ImageClientError(
          "Gemini response did not include an image",
          "gemini",
          "no_image_data",
          true
        );
      }

      const mimeType = imgPart.inlineData.mimeType
        ? normalizeSafeImageMimeType(imgPart.inlineData.mimeType)
        : "image/jpeg";
      if (!mimeType) {
        throw new ImageClientError(
          `Unsupported Gemini image MIME type: ${imgPart.inlineData.mimeType}`,
          "gemini",
          "unsupported_mime_type",
          true
        );
      }

      return {
        base64: imgPart.inlineData.data,
        mimeType,
      };
    } catch (error) {
      if (error instanceof ImageClientError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new ImageClientError(
          `Gemini image generation timed out after ${this.timeout}ms`,
          "gemini",
          "timeout",
          true
        );
      }
      throw new ImageClientError(
        `Gemini image request failed: ${error instanceof Error ? error.message : String(error)}`,
        "gemini",
        "network_error",
        true
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseURL}/models`, {
        headers: { "x-goog-api-key": this.config.apiKey },
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
