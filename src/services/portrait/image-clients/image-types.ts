/**
 * AI Image Generation - Core Types and Interfaces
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
 * Supported Image providers (ordered by default priority)
 * - gemini: Google Gemini native image API (primary when GEMINI_API_KEY is set)
 * - openrouter: OpenRouter OpenAI-compatible multimodal API
 * - aigateway: Vercel AI Gateway (OpenAI compatible)
 */
export type ImageProviderType = "gemini" | "openrouter" | "aigateway";

// =================================================================
// Image Generation Types
// =================================================================

/**
 * Image generation options
 */
export interface ImageGenerationOptions {
  prompt: string;
  signal?: AbortSignal;
  aspectRatio?: "1:1" | "3:4" | "4:5" | "16:9" | "9:16";
}

/**
 * Image generation result
 */
export interface ImageGenerationResult {
  base64: string;
  mimeType: string;
}

// =================================================================
// Client Interface
// =================================================================

/**
 * Unified Image Client Interface
 *
 * All implementations must support:
 * - generateImage(): Generate image from prompt
 * - healthCheck(): Provider availability check
 * - getProviderType(): Get current provider type
 */
export interface IImageClient {
  /**
   * Generate an image from a text prompt
   */
  generateImage(
    options: ImageGenerationOptions
  ): Promise<ImageGenerationResult>;

  /**
   * Check if the provider is available
   */
  healthCheck(): Promise<boolean>;

  /**
   * Get the provider type
   */
  getProviderType(): ImageProviderType;
}

// =================================================================
// Configuration Types
// =================================================================

/**
 * Image Provider Configuration
 * Built from Cloudflare Worker bindings (c.env)
 */
export interface ImageConfig {
  provider: ImageProviderType;
  apiKey: string;
  model?: string;
  baseURL?: string;
  timeout?: number;
  appReferer?: string;
}

/**
 * AI Image specific configuration
 */
export interface AIImageConfig {
  /** Primary Image config */
  image: ImageConfig;

  /** First fallback Image config (optional, kept for backward compatibility) */
  fallbackImage?: ImageConfig;

  /** Ordered fallback Image configs (optional, supports multi-provider fallback) */
  fallbackImages?: ImageConfig[];

  /** Default timeout in milliseconds */
  defaultTimeout: number;
}

/**
 * Cloudflare Worker bindings subset for AI Image
 */
export interface ImageBindings {
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
  APP_URL?: string;
}

// =================================================================
// Raw API Response Types (for transforming provider responses)
// =================================================================

/**
 * OpenAI-compatible response structure (OpenRouter/AI Gateway)
 *
 * Note: For multimodal models like Gemini 2.5 Flash Image, content can be:
 * - A string (text-only response)
 * - An array of content parts (multimodal: text + image)
 */
export interface OpenAICompatibleImageResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?:
        | string
        | Array<{
            type: "text" | "image_url";
            text?: string;
            image_url?: {
              url: string;
            };
          }>;
      images?: Array<{
        image_url?: {
          url?: string;
        };
      }>;
    };
    finish_reason?: string;
  }>;
  error?: {
    message: string;
    type?: string;
    code?: string;
  };
}

// =================================================================
// Error Types
// =================================================================

/**
 * Image Client Error
 */
export class ImageClientError extends Error {
  constructor(
    message: string,
    public readonly provider: ImageProviderType,
    public readonly errorCode: string,
    public readonly retryable: boolean = false,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "ImageClientError";
  }
}

// =================================================================
// Constants
// =================================================================

/**
 * Default configuration values
 */
export const IMAGE_DEFAULT_CONFIG = {
  TIMEOUT: 28000, // 28秒 - 略小于 waitUntil 的 30 秒限制，避免任务被中断
  GEMINI_MODEL: "gemini-3.1-flash-image-preview",
  OPENROUTER_MODEL: "google/gemini-3-pro-image-preview",
  AIGATEWAY_MODEL: "google/gemini-3-pro-image-preview",
  GEMINI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  AIGATEWAY_BASE_URL: "https://ai-gateway.vercel.sh/v1",
  APP_NAME: "GitPortrait",
} as const;

/**
 * Provider-specific configurations
 */
export const IMAGE_PROVIDER_CONFIG = {
  gemini: {
    baseURL: IMAGE_DEFAULT_CONFIG.GEMINI_BASE_URL,
    defaultModel: IMAGE_DEFAULT_CONFIG.GEMINI_MODEL,
  },
  openrouter: {
    baseURL: IMAGE_DEFAULT_CONFIG.OPENROUTER_BASE_URL,
    defaultModel: IMAGE_DEFAULT_CONFIG.OPENROUTER_MODEL,
  },
  aigateway: {
    baseURL: IMAGE_DEFAULT_CONFIG.AIGATEWAY_BASE_URL,
    defaultModel: IMAGE_DEFAULT_CONFIG.AIGATEWAY_MODEL,
  },
} as const;
