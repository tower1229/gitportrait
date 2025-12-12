// Cloudflare KV service client for Hono architecture
// Adapted from original project to work with Hono Context bindings

/**
 * KV Namespace interface matching Cloudflare Workers
 * This is a minimal interface that's compatible with Cloudflare's KVNamespace type
 * The `any` types are intentional to ensure compatibility with Cloudflare's generic types
 */
export interface KVNamespace {
  get(key: string, options?: { type: "json" }): Promise<any>;
  get<T>(key: string, options: { type: "json" }): Promise<T | null>;
  getWithMetadata<T>(
    key: string,
    options: { type: "json" }
  ): Promise<{ value: T | null; metadata: KVMetadata } | null>;
  put(
    key: string,
    value: string | ReadableStream | ArrayBuffer | FormData,
    options?: KVSetOptions
  ): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

/**
 * Type alias for any KV namespace binding from Cloudflare
 * Use this when accepting KV bindings from Hono context
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyKVNamespace = KVNamespace | any;

// KV metadata type
export interface KVMetadata {
  [key: string]: any;
}

// KV set options
export interface KVSetOptions {
  expiration?: number; // Unix timestamp in seconds
  expirationTtl?: number; // TTL in seconds
  metadata?: KVMetadata;
}

// KV client interface
export interface KVClient {
  get<T = unknown>(key: string): Promise<T | null>;
  getWithMetadata<T = unknown>(
    key: string
  ): Promise<{ value: T | null; metadata: KVMetadata | null } | null>;
  getAll<T = unknown>(): Promise<Record<string, T>>;
  has(key: string): Promise<boolean>;
  set<T>(key: string, value: T, options?: KVSetOptions): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

// Cloudflare KV binding client implementation
class CloudflareKVBindingClient implements KVClient {
  private namespace: KVNamespace;
  private readonly logger: Console;

  constructor(namespace: KVNamespace, logger: Console = console) {
    this.namespace = namespace;
    this.logger = logger;
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    try {
      const value = await this.namespace.get(key, { type: "json" });

      if (value === null) {
        return null;
      }

      return value as T;
    } catch (error) {
      this.logger.error(`[KV] Error getting key ${key}:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to get key ${key}: ${errorMessage}`);
    }
  }

  async getWithMetadata<T = unknown>(
    key: string
  ): Promise<{ value: T | null; metadata: KVMetadata | null } | null> {
    try {
      const result = await (this.namespace.getWithMetadata as any)(key, {
        type: "json",
      });

      if (result === null) {
        return null;
      }

      const value = result.value as T;
      const metadata = result.metadata as KVMetadata;

      return {
        value,
        metadata: metadata || null,
      };
    } catch (error) {
      this.logger.error(`[KV] Error getting key ${key} with metadata:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to get key ${key} with metadata: ${errorMessage}`
      );
    }
  }

  async set<T>(
    key: string,
    value: T,
    options: KVSetOptions = {}
  ): Promise<void> {
    try {
      await this.namespace.put(key, JSON.stringify(value), options);
    } catch (error) {
      this.logger.error(`[KV] Error setting key ${key}:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to set key ${key}: ${errorMessage}`);
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.namespace.delete(key);
    } catch (error) {
      this.logger.error(`[KV] Error deleting key ${key}:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to delete key ${key}: ${errorMessage}`);
    }
  }

  async getAll<T = unknown>(): Promise<Record<string, T>> {
    try {
      const result: Record<string, T> = {};
      let cursor: string | undefined;

      do {
        const list = await this.namespace.list({ cursor });
        await Promise.all(
          list.keys.map(async ({ name }) => {
            try {
              const value = await this.get<T>(name);
              if (value !== null) {
                result[name] = value;
              }
            } catch (error) {
              const errorMessage =
                error instanceof Error ? error.message : String(error);
              this.logger.error(
                `[KV] Error processing key ${name}: ${errorMessage}`
              );
            }
          })
        );
        cursor = list.list_complete ? undefined : list.cursor;
      } while (cursor);

      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`[KV] Error listing keys: ${errorMessage}`);
      throw new Error(`Failed to list keys: ${errorMessage}`);
    }
  }

  async has(key: string): Promise<boolean> {
    try {
      const value = await this.namespace.get(key);
      return value !== null;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[KV] Error checking if key exists ${key}: ${errorMessage}`
      );
      throw new Error(`Failed to check if key exists ${key}: ${errorMessage}`);
    }
  }

  async list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }> {
    try {
      const result = await this.namespace.list(options);
      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`[KV] Error listing keys: ${errorMessage}`);
      throw new Error(`Failed to list keys: ${errorMessage}`);
    }
  }
}

// Memory KV store for development/fallback
import { MemoryKVStore } from "./kv-service-memory";

/**
 * Create a KV client from a KV binding
 * This is the main factory function to use in Hono routes
 *
 * @param kvBinding - The KV namespace binding from Hono context (c.env.KV)
 * @param options - Optional configuration
 * @returns KVClient instance
 */
export function createKVClient(
  kvBinding?: AnyKVNamespace,
  options: { logger?: Console } = {}
): KVClient {
  const { logger = console } = options;

  // If KV binding provided, use Cloudflare KV
  if (kvBinding) {
    return new CloudflareKVBindingClient(kvBinding as KVNamespace, logger);
  }

  // Fallback to memory store
  logger.warn("[KV] Without KV binding, using in-memory KV store");
  return new MemoryKVStore();
}

// Re-export memory store for direct use
export { MemoryKVStore };
