/**
 * Cloudflare Bindings Type Bridge
 *
 * 统一的 Cloudflare Workers 类型定义文件。
 *
 * 设计原则：
 * 1. 使用 @cloudflare/workers-types 的全局类型作为基础
 * 2. 通过类型桥接解决与第三方库（如 drizzle-orm）的兼容问题
 * 3. 提供单一的类型导入点，避免分散的类型定义
 *
 * 使用方式：
 * ```typescript
 * import type { Bindings, D1DatabaseLike } from "@/types/platform/bindings";
 * ```
 */

// =================================================================
// 全局类型重新导出
// =================================================================

/**
 * 从 @cloudflare/workers-types 重新导出的类型
 *
 * 这些类型通过 tsconfig.json 的 "types" 配置全局可用，
 * 这里显式导出以便于统一管理和文档化。
 */

// 注意：D1Database, KVNamespace, R2Bucket, Fetcher 是全局类型
// 由 @cloudflare/workers-types 提供，无需显式导入

// =================================================================
// Browser Rendering 类型定义
// =================================================================

/**
 * Browser Rendering 服务接口
 *
 * 用于在 Cloudflare Workers 中使用 Browser Rendering 功能。
 * 参考：https://developers.cloudflare.com/browser-rendering/workers-bindings/
 */
export interface Browser {
  /**
   * 启动一个新的浏览器实例
   * @returns Promise<BrowserInstance> 浏览器实例
   */
  launch(): Promise<BrowserInstance>;
}

/**
 * 浏览器实例接口
 */
export interface BrowserInstance {
  /**
   * 创建新页面
   * @returns Promise<Page> 页面实例
   */
  newPage(): Promise<Page>;

  /**
   * 关闭浏览器
   * @returns Promise<void>
   */
  close(): Promise<void>;
}

/**
 * 页面实例接口
 */
export interface Page {
  /**
   * 设置页面内容
   * @param html HTML 内容
   * @param options 选项
   */
  setContent(html: string, options?: { waitUntil?: 'networkidle0' | 'load' | 'domcontentloaded' }): Promise<void>;

  /**
   * 导航到 URL
   * @param url 目标 URL
   * @param options 选项
   */
  goto(
    url: string,
    options?: {
      waitUntil?: 'networkidle0' | 'load' | 'domcontentloaded';
      timeout?: number; // 毫秒，默认 30000
    }
  ): Promise<void>;

  /**
   * 设置视口大小
   * @param viewport 视口配置
   */
  setViewport(viewport: { width: number; height: number; deviceScaleFactor?: number }): Promise<void>;

  /**
   * 截图
   * @param options 截图选项
   * @returns Promise<ArrayBuffer> 图片数据
   */
  screenshot(options?: { type?: 'png' | 'jpeg'; fullPage?: boolean }): Promise<ArrayBuffer>;

  /**
   * 等待指定时间
   * @param ms 毫秒数
   */
  waitForTimeout(ms: number): Promise<void>;

  /**
   * 关闭页面
   * @returns Promise<void>
   */
  close(): Promise<void>;
}

// =================================================================
// Bindings 接口
// =================================================================

/**
 * Cloudflare Workers 环境绑定接口
 *
 * 包含所有 Cloudflare 服务绑定和环境变量。
 * 这是整个项目的单一真相来源（Single Source of Truth）。
 */
export interface Bindings {
  // -------------------- Cloudflare Services --------------------
  /** D1 SQLite 数据库 */
  DB: D1Database;
  /** KV 键值存储 */
  KV: KVNamespace;
  /** R2 对象存储 */
  R2: R2Bucket;
  /** 静态资源服务 */
  ASSETS: Fetcher;
  /** Browser Rendering 服务 */
  BROWSER: Browser;

  // -------------------- Core Environment Variables --------------------
  /** 应用 URL */
  APP_URL: string;

  // -------------------- GitHub OAuth --------------------
  /** GitHub OAuth Client ID */
  GITHUB_ID: string;
  /** GitHub OAuth Client Secret */
  GITHUB_SECRET: string;
  /** GitHub API Tokens (comma-separated for rotation) */
  GITHUB_TOKENS: string;

  // -------------------- Authentication --------------------
  /** Better Auth Secret */
  BETTER_AUTH_SECRET: string;
  /** Optional dedicated AES key for OAuth token encryption at rest */
  TOKEN_ENCRYPTION_KEY?: string;

  // -------------------- R2 Configuration --------------------
  /** R2 Public URL for accessing stored files */
  R2_PUBLIC_URL: string;

  // -------------------- Image Providers (Optional) --------------------
  /** Pexels API Key */
  PEXELS_API_KEY?: string;
  /** Pixabay API Key */
  PIXABAY_API_KEY?: string;
  /** Unsplash Access Key */
  UNSPLASH_ACCESS_KEY?: string;

  // -------------------- AI Services - Text Generation --------------------
  /** DeepSeek API Key (default text LLM provider) */
  DEEPSEEK_API_KEY?: string;
  /** Google Gemini API Key (primary native image generation provider) */
  GEMINI_API_KEY?: string;
  /** OpenRouter API Key (image generation fallback) */
  OPENROUTER_API_KEY?: string;
  /** Vercel AI Gateway API Key (OpenAI compatible, image fallback) */
  AI_GATEWAY_API_KEY?: string;
  /** AI Brief default model override */
  AI_BRIEF_MODEL?: string;
  /** AI Brief Provider (default: deepseek) */
  AI_BRIEF_PROVIDER?: string;
  /** Pro-tier model id (default: deepseek-v4-pro) */
  AI_MODEL_PRO?: string;
  /** Flash-tier model id (default: deepseek-flash) */
  AI_MODEL_FLASH?: string;
  /** Soul interpretation model override (default: deepseek-flash) */
  AI_MODEL_SOUL?: string;

  // -------------------- Anti-Abuse & Free Tier Guardrails --------------------
  /** Cloudflare Turnstile public site key (optional in local dev) */
  TURNSTILE_SITE_KEY?: string;
  /** Cloudflare Turnstile secret key (optional in local dev) */
  TURNSTILE_SECRET_KEY?: string;
  /** Global daily cap for AI soul text generation (default: 1000) */
  DAILY_AI_TEXT_LIMIT?: string;
  /** Global daily cap for AI portrait image generation (default: 40) */
  DAILY_PORTRAIT_LIMIT?: string;
  /** Per-user free portrait generation limit (default: 2) */
  USER_PORTRAIT_LIMIT?: string;

  // -------------------- Admin & Cache --------------------
  /** Token for cache refresh/admin operations */
  REFRESH_CACHE_TOKEN?: string;

  // -------------------- AI Services - Image Generation (PRD-06) --------------------
  /**
   * 图像生成使用 OpenRouter 或 AI Gateway 提供的 Gemini 模型
   *
   * 提供商优先级：
   * 1. OpenRouter (OPENROUTER_API_KEY) - 推荐，无地区限制
   * 2. AI Gateway (AI_GATEWAY_API_KEY) - 备选，无地区限制
   */
  /** Image Model (default: google/gemini-2.5-flash-image) */
  IMAGE_MODEL?: string;
  /** Image Generation Timeout in ms */
  IMAGE_GENERATION_TIMEOUT?: string;
}

// =================================================================
// 服务层兼容类型
// =================================================================

/**
 * D1 数据库宽松类型
 *
 * 用于服务层构造函数参数，避免 drizzle-orm 类型兼容问题。
 * drizzle() 函数接受的参数类型与 @cloudflare/workers-types 的
 * D1Database 存在细微差异，使用 any 并通过 JSDoc 文档化实际类型。
 *
 * @example
 * ```typescript
 * class MyService {
 *   constructor(db: D1DatabaseLike) {
 *     this.db = drizzle(db);
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type D1DatabaseLike = any;

/**
 * KV 命名空间宽松类型
 *
 * 仅包含服务层实际使用的方法，避免类型冲突。
 */
export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

/**
 * R2 存储桶宽松类型
 *
 * 仅包含服务层实际使用的方法，避免类型冲突。
 */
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

// =================================================================
// 类型守卫
// =================================================================

/**
 * 检查对象是否为有效的 D1Database 实例
 */
export function isD1Database(obj: unknown): obj is D1Database {
  return (
    obj !== null &&
    typeof obj === "object" &&
    "prepare" in obj &&
    "batch" in obj &&
    typeof (obj as D1Database).prepare === "function"
  );
}

/**
 * 检查对象是否为有效的 KVNamespace 实例
 */
export function isKVNamespace(obj: unknown): obj is KVNamespace {
  return (
    obj !== null &&
    typeof obj === "object" &&
    "get" in obj &&
    "put" in obj &&
    "delete" in obj
  );
}

/**
 * 检查对象是否为有效的 R2Bucket 实例
 */
export function isR2Bucket(obj: unknown): obj is R2Bucket {
  return (
    obj !== null &&
    typeof obj === "object" &&
    "put" in obj &&
    "get" in obj &&
    "delete" in obj
  );
}
