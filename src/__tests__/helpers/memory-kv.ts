export interface KVMetadata {
  expiration?: number;
  expirationTtl?: number;
  [key: string]: unknown;
}

export interface KVSetOptions {
  expiration?: number;
  expirationTtl?: number;
  metadata?: KVMetadata;
}

export class MemoryKVStore {
  private store: Map<string, { value: unknown; metadata?: KVMetadata }> =
    new Map();

  async get<T = unknown>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;

    if (
      entry.metadata?.expiration &&
      entry.metadata.expiration < Math.floor(Date.now() / 1000)
    ) {
      await this.delete(key);
      return null;
    }

    return entry.value as T;
  }

  async set<T>(
    key: string,
    value: T,
    options: KVSetOptions = {}
  ): Promise<void> {
    const metadata: KVMetadata = { ...(options.metadata || {}) };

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

  async clear(): Promise<void> {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}
