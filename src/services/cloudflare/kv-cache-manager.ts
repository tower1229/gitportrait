// Cache Manager for Hono architecture
// Abstracts KV operations with prefixing and batch operations

import {
  createKVClient,
  KVClient,
  KVMetadata,
  KVSetOptions,
  AnyKVNamespace,
} from "./kv-service";

// Cache constants
export const CACHE_MANAGER_PREFIX = "vk-cache:";
export const CACHE_IMAGE_PREFIX = "background_image:";

// Queue management constants
export const QUEUE_CONSTANTS = {
  QUEUE_KEY: "r2_image_queue",
  STATS_KEY: "r2_queue_stats",
  MAX_QUEUE_SIZE: 20,
  QUEUE_TTL: 12 * 60 * 60 * 1000, // 12 hours
  CLEANUP_BATCH_SIZE: 50,
  MIN_ACCESS_COUNT: 1,
  CURRENT_VERSION: "1.0",
} as const;

/**
 * CacheManager - High-level cache abstraction over KV
 *
 * Usage in Hono routes:
 * ```typescript
 * const cache = new CacheManager(c.env.KV);
 * await cache.set("user:123", userData, { expirationTtl: 3600 });
 * const data = await cache.get<UserData>("user:123");
 * ```
 */
export class CacheManager {
  private kvClient: KVClient;
  private prefix: string;

  constructor(kvBinding?: AnyKVNamespace, prefix = CACHE_MANAGER_PREFIX) {
    this.kvClient = createKVClient(kvBinding);
    this.prefix = prefix;
  }

  /**
   * Set a value in cache
   */
  async set<T>(key: string, value: T, options?: KVSetOptions): Promise<void> {
    const fullKey = this.prefix + key;

    try {
      await this.kvClient.set(fullKey, value, options);
      console.log(
        `Cache set: ${fullKey} with options: ${JSON.stringify(options)}`
      );
    } catch (error) {
      console.error("KV set error:", error);
    }
  }

  /**
   * Get a value from cache
   * If JSON parsing fails (corrupted cache), automatically delete the corrupted cache
   */
  async get<T>(key: string): Promise<T | null> {
    const fullKey = this.prefix + key;

    try {
      const cacheItem = await this.kvClient.get(fullKey);

      if (!cacheItem) {
        return null;
      }

      return cacheItem as T;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Check if error is JSON parsing error (corrupted cache)
      const isJsonParseError =
        errorMessage.includes("Unterminated string in JSON") ||
        errorMessage.includes("Unexpected token") ||
        errorMessage.includes("JSON") ||
        errorMessage.includes("parse");

      if (isJsonParseError) {
        console.warn(
          `⚠️ [CacheManager] Corrupted cache detected for ${fullKey}, deleting...`
        );
        // Delete corrupted cache
        try {
          await this.delete(key);
          console.log(`🗑️ [CacheManager] Corrupted cache deleted for ${fullKey}`);
        } catch (deleteError) {
          console.warn(
            `⚠️ [CacheManager] Failed to delete corrupted cache for ${fullKey}:`,
            deleteError
          );
        }
      } else {
        console.error("KV get error:", error);
      }

      return null;
    }
  }

  /**
   * Get a value with its metadata
   */
  async getWithMetadata<T>(
    key: string
  ): Promise<{ value: T | null; metadata: KVMetadata | null }> {
    const fullKey = this.prefix + key;

    try {
      const cacheItem = await this.kvClient.getWithMetadata(fullKey);

      if (!cacheItem) {
        return { value: null, metadata: null };
      }

      return { value: cacheItem.value as T, metadata: cacheItem.metadata };
    } catch (error) {
      console.error("KV get error:", error);
      return { value: null, metadata: null };
    }
  }

  /**
   * Delete a value from cache
   */
  async delete(key: string): Promise<boolean> {
    const fullKey = this.prefix + key;

    try {
      await this.kvClient.delete(fullKey);
      return true;
    } catch (error) {
      console.error("Error deleting cache item:", error);
      return false;
    }
  }

  /**
   * Batch delete multiple keys
   * Performs parallel deletions for efficiency
   */
  async batchDelete(keys: string[]): Promise<{
    success: boolean[];
    totalDeleted: number;
    errors: string[];
  }> {
    const result = {
      success: new Array(keys.length).fill(false),
      totalDeleted: 0,
      errors: [] as string[],
    };

    if (keys.length === 0) {
      return result;
    }

    try {
      console.log(`🚀 Batch deleting ${keys.length} KV items`);
      const startTime = Date.now();

      // Parallel delete all KV items
      const deletePromises = keys.map(async (key, index) => {
        try {
          const fullKey = this.prefix + key;
          await this.kvClient.delete(fullKey);
          return { index, success: true, error: null };
        } catch (error) {
          return {
            index,
            success: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      });

      const deleteResults = await Promise.allSettled(deletePromises);

      // Process results
      deleteResults.forEach((promiseResult, index) => {
        if (promiseResult.status === "fulfilled") {
          const deleteResult = promiseResult.value;
          result.success[deleteResult.index] = deleteResult.success;

          if (deleteResult.success) {
            result.totalDeleted++;
          } else if (deleteResult.error) {
            result.errors.push(
              `Failed to delete ${keys[deleteResult.index]}: ${
                deleteResult.error
              }`
            );
          }
        } else {
          result.errors.push(
            `Promise failed for ${keys[index]}: ${promiseResult.reason}`
          );
        }
      });

      const duration = Date.now() - startTime;
      console.log(
        `✅ KV batch delete completed in ${duration}ms: ${result.totalDeleted}/${keys.length} successful`
      );

      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.error("Error in KV batch delete:", error);
      result.errors.push(`Batch delete failed: ${errorMessage}`);
      return result;
    }
  }

  /**
   * List keys with a given prefix
   */
  async listKeys(prefix: string): Promise<string[]> {
    try {
      const keys = await this.kvClient.list({ prefix: this.prefix + prefix });
      return keys.keys.map((key) => key.name);
    } catch (error) {
      console.error("Error listing keys:", error);
      return [];
    }
  }

  /**
   * Check if a key exists
   */
  async has(key: string): Promise<boolean> {
    const fullKey = this.prefix + key;

    try {
      return await this.kvClient.has(fullKey);
    } catch (error) {
      console.error("Error checking key existence:", error);
      return false;
    }
  }
}

/**
 * Factory function to create a CacheManager from Hono context
 *
 * @param kvBinding - KV namespace from c.env.KV
 * @param prefix - Optional prefix for all keys
 */
export function createCacheManager(
  kvBinding?: AnyKVNamespace,
  prefix = CACHE_MANAGER_PREFIX
): CacheManager {
  return new CacheManager(kvBinding, prefix);
}
