/**
 * OpenRouter Image Client
 *
 * Uses OpenRouter's OpenAI-compatible API with Gemini models for image generation.
 */

import type { ImageConfig } from "./image-types";
import { IMAGE_DEFAULT_CONFIG } from "./image-types";
import { OpenAICompatibleImageClient } from "./openai-compatible-image";

export class OpenRouterImageClient extends OpenAICompatibleImageClient {
  constructor(config: ImageConfig) {
    super(config, {
      provider: "openrouter",
      displayName: "OpenRouter",
      logPrefix: "OpenRouterImageClient",
    });
  }

  protected override getExtraHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "X-Title": IMAGE_DEFAULT_CONFIG.APP_NAME,
    };
    const referer = this.config.appReferer?.trim();
    if (referer) {
      headers["HTTP-Referer"] = referer;
    }
    return headers;
  }
}
