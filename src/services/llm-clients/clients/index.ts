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

export { LLMClientError, DEFAULT_CONFIG, SUPPORTED_MODELS } from "./types";

// =================================================================
// LLM Clients
// =================================================================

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

export { OpenRouterImageClient } from "./openrouter-image";
export { AIGatewayImageClient } from "./aigateway-image";

// Image Factory
export { ImageClientFactory, ImageConfigFactory, createImageClient } from "./image-factory";

// =================================================================
// Legacy Compatibility (Deprecated)
// =================================================================

/**
 * @deprecated Use ImageClientError from "./image-types" instead
 */
export { ImageGenerationError as GeminiImageError } from "./gemini-image";

/**
 * @deprecated Use createImageClient from "./image-factory" instead
 */
export { createGeminiImageClient } from "./gemini-image";

/**
 * @deprecated Use ImageClient from new architecture instead
 */
export { ImageClient as GeminiImageClient } from "./gemini-image";

/**
 * @deprecated Use ImageClientConfig from "./image-types" instead
 */
export type { ImageClientConfig as GeminiImageConfig } from "./gemini-image";
