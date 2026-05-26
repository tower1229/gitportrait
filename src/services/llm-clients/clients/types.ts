/**
 * AI Brief - Core Types and Interfaces
 *
 * Design Principles:
 * - All configuration via c.env (Hono bindings) - NO process.env
 * - Dependency injection for all external dependencies
 * - Type-safe interfaces with strict TypeScript
 * - Fail fast with explicit error handling
 */

// =================================================================
// Provider Types
// =================================================================

/**
 * Supported LLM providers
 * - deepseek: DeepSeek API (default for text LLM)
 * - openrouter: Legacy / dev comparison (image uses separate client)
 * - aigateway: Vercel AI Gateway (OpenAI compatible)
 */
export type LLMProviderType = "deepseek" | "openrouter" | "aigateway";

export type DeepSeekThinkingType = "enabled" | "disabled";

export interface DeepSeekThinkingOptions {
  type: DeepSeekThinkingType;
}

/**
 * Chat message format (OpenAI compatible)
 */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Chat completion options
 */
export interface ChatOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  frequency_penalty?: number;
  presence_penalty?: number;
  timeout?: number;
  stream?: boolean;
  response_format?: ResponseFormat;
  /** DeepSeek thinking mode */
  thinking?: DeepSeekThinkingOptions;
  /** DeepSeek reasoning effort (when thinking enabled) */
  reasoning_effort?: string;
  /** AbortSignal for cancelling the request (optional, for timeout control) */
  signal?: AbortSignal;
}

/**
 * Response format for structured output
 */
export interface ResponseFormat {
  type: "json_object" | "text";
}

/**
 * Chat completion response
 */
export interface ChatResponse {
  choices: Array<{
    message: {
      content: string;
      role: string;
    };
    finish_reason: string;
  }>;
  usage: TokenUsage;
  model: string;
  created: number;
}

/**
 * Stream chunk for SSE responses
 */
export interface StreamChunk {
  choices: Array<{
    delta: {
      content?: string;
      role?: string;
    };
    finish_reason?: string;
  }>;
  usage?: TokenUsage;
  model: string;
}

/**
 * Token usage statistics
 */
export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// =================================================================
// Client Interface
// =================================================================

/**
 * Unified LLM Client Interface
 *
 * All implementations must support:
 * - chat(): Synchronous completion
 * - chatStream(): Streaming completion (AsyncGenerator)
 * - healthCheck(): Provider availability check
 */
export interface ILLMClient {
  /**
   * Execute a chat completion
   */
  chat(options: ChatOptions): Promise<ChatResponse>;

  /**
   * Execute a streaming chat completion
   */
  chatStream(options: ChatOptions): AsyncGenerator<StreamChunk, void, unknown>;

  /**
   * Check if the provider is available
   */
  healthCheck(): Promise<boolean>;

  /**
   * Get the provider type
   */
  getProviderType(): LLMProviderType;
}

// =================================================================
// Configuration Types
// =================================================================

/**
 * LLM Provider Configuration
 * Built from Cloudflare Worker bindings (c.env)
 */
export interface LLMConfig {
  provider: LLMProviderType;
  apiKey: string;
  model: string;
  baseURL?: string;
  appName?: string;
  timeout?: number;
}

/**
 * AI Brief specific configuration
 */
export interface AIBriefConfig {
  /** Primary LLM config */
  llm: LLMConfig;

  /** Fallback LLM config (optional) */
  fallbackLLM?: LLMConfig;

  /** Default timeout in milliseconds */
  defaultTimeout: number;

  /** Max tokens for generation */
  maxTokens: number;

  /** Temperature for generation */
  temperature: number;
}

/**
 * Cloudflare Worker bindings subset for AI
 */
export interface AIBindings {
  DEEPSEEK_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  AI_BRIEF_MODEL?: string;
  AI_BRIEF_PROVIDER?: string;
  AI_MODEL_PRO?: string;
  AI_MODEL_FLASH?: string;
  GEMINI_API_KEY?: string;
}

// =================================================================
// Raw API Response Types (for transforming provider responses)
// =================================================================

/**
 * Raw choice from API response (before transformation)
 */
export interface RawChoice {
  message: {
    content: string;
    role: string;
    reasoning_content?: string;
  };
  finish_reason: string;
}

/**
 * Raw stream choice from API response (before transformation)
 */
export interface RawStreamChoice {
  delta?: {
    content?: string;
    role?: string;
    reasoning_content?: string;
  };
  finish_reason?: string;
}

/**
 * Raw API response from LLM providers (OpenRouter, AIGateway)
 */
export interface RawAPIResponse {
  choices: RawChoice[];
  usage?: TokenUsage;
  model: string;
  created?: number;
}

/**
 * Raw stream chunk from LLM providers
 */
export interface RawStreamChunk {
  choices: RawStreamChoice[];
  usage?: TokenUsage;
  model: string;
}

// =================================================================
// Error Types
// =================================================================

/**
 * LLM Client Error
 */
export class LLMClientError extends Error {
  constructor(
    message: string,
    public readonly provider: LLMProviderType,
    public readonly errorCode: string,
    public readonly retryable: boolean = false,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "LLMClientError";
  }
}

// =================================================================
// Constants
// =================================================================

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG = {
  TIMEOUT: 60000,
  MAX_TOKENS: 2048,
  TEMPERATURE: 0.7,
  DEEPSEEK_MODEL_PRO: "deepseek-v4-pro",
  DEEPSEEK_MODEL_FLASH: "deepseek-v4-flash",
  DEEPSEEK_BASE_URL: "https://api.deepseek.com",
  OPENROUTER_MODEL: "openai/gpt-4.1-mini",
  AIGATEWAY_MODEL: "openai/gpt-4.1-mini",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  AIGATEWAY_BASE_URL: "https://api.vercel.ai/v1",
  APP_NAME: "GitPortrait",
} as const;
