// Memory-based KV store for local development or fallback
import type { KVClient, KVMetadata, KVSetOptions } from "./kv-service";

export class MemoryKVStore implements KVClient {
  private store: Map<string, { value: unknown; metadata?: KVMetadata }> =
    new Map();

  async get<T = unknown>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;

    // Handle expiration
    if (
      entry.metadata?.expiration &&
      entry.metadata.expiration < Math.floor(Date.now() / 1000)
    ) {
      await this.delete(key);
      return null;
    }

    return entry.value as T;
  }

  async getWithMetadata<T = unknown>(
    key: string
  ): Promise<{ value: T | null; metadata: KVMetadata | null } | null> {
    const entry = this.store.get(key);
    if (!entry) return null;

    // Handle expiration
    if (
      entry.metadata?.expiration &&
      entry.metadata.expiration < Math.floor(Date.now() / 1000)
    ) {
      await this.delete(key);
      return null;
    }

    return {
      value: entry.value as T,
      metadata: entry.metadata || null,
    };
  }

  async getAll<T = unknown>(): Promise<Record<string, T>> {
    const result: Record<string, T> = {};
    for (const [key, entry] of this.store.entries()) {
      // Skip expired entries
      if (
        entry.metadata?.expiration &&
        entry.metadata.expiration < Math.floor(Date.now() / 1000)
      ) {
        continue;
      }
      result[key] = entry.value as T;
    }
    return result;
  }

  async has(key: string): Promise<boolean> {
    const entry = this.store.get(key);
    if (!entry) return false;

    // Check expiration
    if (
      entry.metadata?.expiration &&
      entry.metadata.expiration < Math.floor(Date.now() / 1000)
    ) {
      await this.delete(key);
      return false;
    }

    return true;
  }

  async set<T>(
    key: string,
    value: T,
    options: KVSetOptions = {}
  ): Promise<void> {
    const metadata: KVMetadata = {
      ...(options.metadata || {}),
    };

    // Handle expiration
    if (options.expirationTtl) {
      metadata.expiration =
        Math.floor(Date.now() / 1000) + options.expirationTtl;
      metadata.expirationTtl = options.expirationTtl;
    } else if (options.expiration) {
      metadata.expiration = options.expiration;
    }

    this.store.set(key, { value, metadata });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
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
      let keys = Array.from(this.store.keys());

      // Filter by prefix if provided
      if (options?.prefix) {
        keys = keys.filter((key) => key.startsWith(options.prefix!));
      }

      // Apply limit if provided
      if (options?.limit && options.limit > 0) {
        keys = keys.slice(0, options.limit);
      }

      return {
        keys: keys.map((key) => ({ name: key })),
        list_complete: true,
        cursor: undefined,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to list keys: ${errorMessage}`);
    }
  }

  // Helper method to clear all entries (useful for testing)
  async clear(): Promise<void> {
    this.store.clear();
  }

  // Helper method to get store size
  get size(): number {
    return this.store.size;
  }
}
