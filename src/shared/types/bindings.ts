export interface Bindings {
  DB: D1Database;
  KV: KVNamespace;
  R2: R2Bucket;
  ASSETS: Fetcher;

  APP_URL: string;
  EDGE_ORIGIN_SECRET?: string;

  GITHUB_ID: string;
  GITHUB_SECRET: string;
  GITHUB_TOKENS: string;

  BETTER_AUTH_SECRET: string;
  TOKEN_ENCRYPTION_KEY?: string;

  OPENAI_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  AI_GATEWAY_API_KEY?: string;
  AI_MODEL_FLASH?: string;
  AI_MODEL_SOUL?: string;

  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  DAILY_AI_TEXT_LIMIT?: string;
  DAILY_PORTRAIT_LIMIT?: string;
  USER_PORTRAIT_LIMIT?: string;

  REFRESH_CACHE_TOKEN?: string;

  IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
}

export type D1DatabaseLike = D1Database;

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream | Blob,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<unknown>;
  delete(key: string | string[]): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
    delimiter?: string;
    include?: ("httpMetadata" | "customMetadata")[];
  }): Promise<{
    objects: Array<{
      key: string;
      size: number;
      uploaded: Date;
      customMetadata?: Record<string, string>;
    }>;
    truncated: boolean;
    cursor?: string;
  }>;
}
