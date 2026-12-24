/**
 * AI Gateway Image Client
 *
 * Uses Vercel AI Gateway's OpenAI-compatible API for image generation.
 */

import type { ImageConfig } from "./image-types";
import { OpenAICompatibleImageClient } from "./openai-compatible-image";

export class AIGatewayImageClient extends OpenAICompatibleImageClient {
  constructor(config: ImageConfig) {
    super(config, {
      provider: "aigateway",
      displayName: "AI Gateway",
      logPrefix: "AIGatewayImageClient",
    });
  }
}
