/**
 * AI Brief Service
 *
 * Shared AI infrastructure including LLM clients and configuration.
 * Pipeline modules have been moved to ai-portrait service.
 */

// Configuration
export { AIConfigFactory, type AIConfigValidation } from "./config";

// LLM Clients
export {
  type ILLMClient,
  type LLMConfig,
  type LLMProviderType,
  type ChatMessage,
  type ChatOptions,
  type ChatResponse,
  type StreamChunk,
  type AIBindings,
  type AIBriefConfig,
  LLMClientError,
  DEFAULT_CONFIG,
  SUPPORTED_MODELS,
  LLMClientFactory,
  OpenRouterClient,
  AIGatewayClient,
} from "./clients";
