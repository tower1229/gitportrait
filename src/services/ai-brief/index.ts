/**
 * AI Brief Service
 *
 * Main entry point for AI Brief functionality.
 * Provides AI-powered analysis and brief generation for GitHub profiles.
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

// Pipeline
export {
  type PipelineStage,
  type PipelineStatus,
  type GitHubUserInput,
  type MultiDimensionScoreInput,
  type PipelineInput,
  type PipelineOutput,
  type BriefResult,
  type StageProgress,
  type ProgressCallback,
  PipelineOrchestrator,
  AnalyzerModule,
  DeepAnalyzerModule,
  WriterModule,
} from "./pipeline";

// Streaming
export { StreamingService, type SSEEvent, type SSEEventType } from "./streaming";

// Brief Service
export { BriefService, type BriefStatus, type BriefData, type BriefStatusResponse } from "./brief-service";

