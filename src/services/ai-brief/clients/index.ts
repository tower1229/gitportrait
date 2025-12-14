/**
 * AI Brief - LLM Clients Module
 *
 * Exports all LLM client types and implementations.
 */

// Types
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

// Clients
export { OpenRouterClient } from "./openrouter";
export { AIGatewayClient } from "./aigateway";

// Gemini Image Client (PRD-06)
export {
  GeminiImageClient,
  createGeminiImageClient,
  GeminiImageError,
  type GeminiImageConfig,
  type ImageGenerationOptions,
  type ImageGenerationResult,
} from "./gemini-image";

// Factory
export { LLMClientFactory } from "./factory";
