/**
 * LLM Clients - LLM & Image Clients Module
 *
 * Exports all LLM and Image client types and implementations.
 */

// =================================================================
// LLM Types
// =================================================================

export type {
  ILLMClient,
  LLMConfig,
  LLMProviderType,
  ChatMessage,
  ChatOptions,
  ChatResponse,
  StreamChunk,
  TokenUsage,
  ResponseFormat,
  AIBindings,
  AIBriefConfig,
} from "./types";

export { LLMClientError, DEFAULT_CONFIG } from "./types";

// =================================================================
// LLM Clients
// =================================================================

export { DeepSeekClient } from "./deepseek";
export { OpenRouterClient } from "./openrouter";
export { AIGatewayClient } from "./aigateway";

// LLM Factory
export { LLMClientFactory } from "./factory";

// =================================================================
// Image Types (New Architecture)
// =================================================================

export type {
  IImageClient,
  ImageConfig,
  AIImageConfig,
  ImageBindings,
  ImageProviderType,
  ImageGenerationOptions,
  ImageGenerationResult,
  OpenAICompatibleImageResponse,
} from "./image-types";

export {
  ImageClientError,
  IMAGE_DEFAULT_CONFIG,
  IMAGE_PROVIDER_CONFIG,
} from "./image-types";

// =================================================================
// Image Clients (New Architecture)
// =================================================================

export { GeminiImageClient } from "./gemini-image";
export { OpenRouterImageClient } from "./openrouter-image";
export { AIGatewayImageClient } from "./aigateway-image";

// Image Factory
export { ImageClientFactory, ImageConfigFactory, createImageClient } from "./image-factory";
