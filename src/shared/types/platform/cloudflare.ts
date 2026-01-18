/**
 * Cloudflare 平台类型定义
 *
 * @deprecated 此文件中的 D1Database、KVNamespace、R2Bucket 类型已废弃。
 * 请使用 @cloudflare/workers-types 提供的全局类型，
 * 或从 "@/types/platform/bindings" 导入。
 *
 * 主要包含：
 * - Cloudflare KV 存储类型 (deprecated - use global KVNamespace)
 * - D1 数据库类型 (deprecated - use global D1Database)
 * - Workers 环境类型 (deprecated - use Bindings from bindings.ts)
 * - R2 对象存储类型 (deprecated - use global R2Bucket)
 * - 平台特定 API 类型
 *
 * 版本：V2.1 - 类型已迁移至 bindings.ts
 * 状态：维护模式 - 仅保留向后兼容，新代码请使用 bindings.ts
 *
 * @see {@link ./bindings.ts} 统一的类型定义
 */

// Cloudflare platform types - unified definitions
// Merged from cloudflare-kv.d.ts and d1.d.ts

// ============================================================================
// Cloudflare KV Types
// ============================================================================

/**
 * Cloudflare KV client interface for key-value operations
 */
export interface CloudflareKVClient {
  get<T = unknown>(key: string): Promise<T | null>;
  getAll<T = unknown>(): Promise<Record<string, T>>;
  has(key: string): Promise<boolean>;
  digest?(): Promise<string>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

/**
 * KV stored value wrapper with expiry information
 */
export interface KVStoredValue<T> {
  value: T;
  expiry: number; // 过期时间戳
}

// ============================================================================
// Cloudflare R2 Types
// ============================================================================

/**
 * Cloudflare R2 bucket interface for object storage operations
 *
 * @deprecated 请使用 @cloudflare/workers-types 提供的全局 R2Bucket 类型
 */
export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
        contentDisposition?: string;
        contentEncoding?: string;
        contentLanguage?: string;
        expires?: Date;
      };
      customMetadata?: Record<string, string>;
    }
  ): Promise<R2Object | null>;

  get(
    key: string,
    options?: {
      onlyIf?: R2Conditional;
      range?: R2Range;
    }
  ): Promise<R2ObjectBody | null>;

  head(
    key: string,
    options?: {
      onlyIf?: R2Conditional;
    }
  ): Promise<R2Object | null>;

  delete(keys: string | string[]): Promise<void>;

  list(options?: {
    limit?: number;
    prefix?: string;
    cursor?: string;
    delimiter?: string;
    include?: ("httpMetadata" | "customMetadata")[];
  }): Promise<R2Objects>;
}

/**
 * R2 object metadata and information
 */
export interface R2Object {
  key: string;
  version: string;
  size: number;
  etag: string;
  uploaded: Date;
  httpMetadata?: R2HTTPMetadata;
  customMetadata?: Record<string, string>;
  range?: R2Range;
}

/**
 * R2 object with body content for reading
 */
export interface R2ObjectBody extends R2Object {
  body: ReadableStream;
  bodyUsed: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  json<T>(): Promise<T>;
  blob(): Promise<Blob>;
}

/**
 * HTTP metadata for R2 objects
 */
export interface R2HTTPMetadata {
  contentType?: string;
  cacheControl?: string;
  contentDisposition?: string;
  contentEncoding?: string;
  contentLanguage?: string;
  expires?: Date;
}

/**
 * R2 list operation result
 */
export interface R2Objects {
  objects: R2Object[];
  truncated: boolean;
  cursor?: string;
  delimitedPrefixes: string[];
}

/**
 * Conditional operations for R2
 */
export interface R2Conditional {
  etagMatches?: string;
  etagDoesNotMatch?: string;
  uploadedBefore?: Date;
  uploadedAfter?: Date;
}

/**
 * Range specification for R2 operations
 */
export interface R2Range {
  offset?: number;
  length?: number;
  suffix?: number;
}

// ============================================================================
// Cloudflare D1 Database Types
// ============================================================================

/**
 * Cloudflare D1 database interface
 *
 * @deprecated 请使用 @cloudflare/workers-types 提供的全局 D1Database 类型
 */
export interface D1Database {
  exec(query: string): Promise<any>;
  prepare(query: string): D1PreparedStatement;
  batch<T = any>(statements: D1PreparedStatement[]): Promise<T[]>;
}

/**
 * D1 prepared statement for parameterized queries
 */
export interface D1PreparedStatement {
  bind(...values: any[]): D1PreparedStatement;
  first<T = any>(): Promise<T | null>;
  run<T = any>(): Promise<D1Result<T>>;
  all<T = any>(): Promise<D1Result<T>>;
}

/**
 * D1 query execution result
 */
export interface D1Result<T = any> {
  results?: T[];
  success: boolean;
  error?: string;
  meta?: any;
}

// ============================================================================
// Cloudflare Workers Environment
// ============================================================================

/**
 * Cloudflare Workers environment bindings
 */
export interface CloudflareEnv {
  // R2 Buckets
  R2: R2Bucket;

  // D1 Databases
  DB?: D1Database;

  // KV Namespaces
  KV?: KVNamespace;

  // Environment variables
  [key: string]: any;
}

/**
 * Standard Cloudflare KV namespace interface
 *
 * @deprecated 请使用 @cloudflare/workers-types 提供的全局 KVNamespace 类型
 */
export interface KVNamespace {
  get(
    key: string,
    options?: { type?: "text" | "json" | "arrayBuffer" | "stream" }
  ): Promise<any>;
  put(
    key: string,
    value: string | ArrayBuffer | ReadableStream,
    options?: {
      expirationTtl?: number;
      expiration?: number;
      metadata?: any;
    }
  ): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: Array<{ name: string; expiration?: number; metadata?: any }>;
    list_complete: boolean;
    cursor?: string;
  }>;
}

// ============================================================================
// Global Declarations
// ============================================================================

// Note: Global declarations are handled by the original files for compatibility
