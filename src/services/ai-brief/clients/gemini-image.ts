/**
 * Gemini Image Generation Client
 *
 * Uses Google's Gemini 2.5 Flash Image model for AI portrait generation.
 * Implements the same generateContent API as text generation but with image output.
 *
 * Design Principles:
 * - All configuration via c.env (Hono bindings) - NO process.env
 * - Dependency injection for all external dependencies
 * - Fail fast with explicit error handling
 */

// =================================================================
// Types
// =================================================================

/**
 * Gemini Image generation configuration
 */
export interface GeminiImageConfig {
  apiKey: string;
  model?: string;
  timeout?: number;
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
 * Gemini API response structure
 */
interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType: string;
          data: string;
        };
      }>;
    };
    finishReason?: string;
  }>;
  error?: {
    code: number;
    message: string;
    status: string;
  };
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_MODEL = "gemini-2.5-flash-preview-05-20";
const DEFAULT_TIMEOUT = 60000; // 60 seconds for image generation
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

// =================================================================
// Error Classes
// =================================================================

export class GeminiImageError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode?: number,
    public readonly retryable: boolean = false
  ) {
    super(message);
    this.name = "GeminiImageError";
  }
}

// =================================================================
// Client Implementation
// =================================================================

/**
 * Gemini Image Generation Client
 *
 * Usage:
 * ```typescript
 * const client = new GeminiImageClient({
 *   apiKey: c.env.GEMINI_API_KEY,
 * });
 * const result = await client.generateImage({ prompt: "A movie poster..." });
 * // result.base64 contains the image data
 * // result.mimeType is "image/png"
 * ```
 */
export class GeminiImageClient {
  private readonly config: GeminiImageConfig;
  private readonly model: string;
  private readonly timeout: number;

  constructor(config: GeminiImageConfig) {
    if (!config.apiKey) {
      throw new GeminiImageError(
        "GEMINI_API_KEY is required",
        "missing_api_key",
        undefined,
        false
      );
    }

    this.config = config;
    this.model = config.model || DEFAULT_MODEL;
    this.timeout = config.timeout || DEFAULT_TIMEOUT;
  }

  /**
   * Generate an image from a text prompt
   *
   * @param options - Image generation options
   * @returns Generated image as base64 with mime type
   * @throws GeminiImageError on failure
   */
  async generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult> {
    const { prompt, aspectRatio = "1:1" } = options;

    // Enhance prompt with aspect ratio and quality hints
    const enhancedPrompt = this.enhancePrompt(prompt, aspectRatio);

    const url = `${BASE_URL}/models/${this.model}:generateContent?key=${this.config.apiKey}`;

    const requestBody = {
      contents: [
        {
          parts: [
            {
              text: enhancedPrompt,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE", "TEXT"],
      },
    };

    console.log(
      `[GeminiImageClient] Generating image with model: ${this.model}`
    );

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          `[GeminiImageClient] API error: ${response.status} - ${errorText}`
        );

        throw new GeminiImageError(
          `Gemini API error: ${response.status}`,
          "api_error",
          response.status,
          response.status >= 500 || response.status === 429
        );
      }

      const data: GeminiResponse = await response.json();

      // Check for API-level errors
      if (data.error) {
        throw new GeminiImageError(
          data.error.message,
          data.error.status,
          data.error.code,
          data.error.code >= 500 || data.error.code === 429
        );
      }

      // Extract image from response
      const imageData = this.extractImageFromResponse(data);

      if (!imageData) {
        console.error(
          "[GeminiImageClient] No image in response:",
          JSON.stringify(data, null, 2)
        );
        throw new GeminiImageError(
          "No image generated in response",
          "no_image_in_response",
          undefined,
          true
        );
      }

      console.log(
        `[GeminiImageClient] Image generated successfully, mime type: ${imageData.mimeType}`
      );

      return imageData;
    } catch (error) {
      if (error instanceof GeminiImageError) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new GeminiImageError(
          "Image generation timed out",
          "timeout",
          undefined,
          true
        );
      }

      console.error("[GeminiImageClient] Unexpected error:", error);
      throw new GeminiImageError(
        error instanceof Error ? error.message : "Unknown error",
        "unknown_error",
        undefined,
        false
      );
    }
  }

  /**
   * Health check - verify API key is valid
   */
  async healthCheck(): Promise<boolean> {
    try {
      // Use a simple text generation request to verify API key
      const url = `${BASE_URL}/models/${this.model}?key=${this.config.apiKey}`;

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      });

      return response.ok;
    } catch {
      return false;
    }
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
   * Extract image data from Gemini response
   */
  private extractImageFromResponse(
    response: GeminiResponse
  ): ImageGenerationResult | null {
    if (!response.candidates || response.candidates.length === 0) {
      return null;
    }

    const candidate = response.candidates[0];
    if (!candidate.content?.parts) {
      return null;
    }

    // Find the first image part
    for (const part of candidate.content.parts) {
      if (part.inlineData?.data && part.inlineData?.mimeType) {
        return {
          base64: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        };
      }
    }

    return null;
  }
}

/**
 * Factory function to create GeminiImageClient from Hono bindings
 *
 * @param bindings - Cloudflare Worker bindings containing GEMINI_API_KEY
 * @returns GeminiImageClient instance
 */
export function createGeminiImageClient(bindings: {
  GEMINI_API_KEY?: string;
  GEMINI_IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
}): GeminiImageClient {
  return new GeminiImageClient({
    apiKey: bindings.GEMINI_API_KEY || "",
    model: bindings.GEMINI_IMAGE_MODEL,
    timeout: bindings.IMAGE_GENERATION_TIMEOUT
      ? parseInt(bindings.IMAGE_GENERATION_TIMEOUT, 10)
      : undefined,
  });
}
