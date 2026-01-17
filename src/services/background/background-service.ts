/**
 * Background Image Service
 *
 * Main orchestrator for background image management.
 * Implements the complete flow: fetch -> upload -> queue -> redirect.
 *
 * Features:
 * - Weighted random source selection
 * - KV-based image queue management
 * - R2 storage with same-origin URLs
 * - Automatic cleanup of expired images
 */

import type {
  ImageApiKeys,
  QueuedImage,
  ImageCacheQueue,
  QueueOperationResult,
  CleanupResult,
  BackgroundResult,
  QueueConfig,
} from "@/types";
import type { KVClient } from "../cloudflare/kv-service";
import type { R2ImageClient } from "../cloudflare/r2";
import { createImageSourceManager, type ImageSourceManager } from "./image-source-manager";
import {
  createPexelsFetcher,
  createPixabayFetcher,
  createUnsplashFetcher,
  createDirectFetcher,
  type ImageFetcher,
} from "./image-fetchers";

// Default queue configuration
// maxSize set to 30 for better cache utilization
const DEFAULT_QUEUE_CONFIG: QueueConfig = {
  maxSize: 30,
  ttl: 7 * 24 * 60 * 60 * 1000, // 7 days
  kvKey: "background_image_queue",
};

// Preload threshold: trigger preload when queue is below this ratio
const PRELOAD_THRESHOLD = 0.8;

// Queue threshold for async vs sync filling
const QUEUE_THRESHOLD = 15;

export interface BackgroundServiceConfig {
  kv: KVClient;
  r2: R2ImageClient;
  apiKeys: ImageApiKeys;
  queueConfig?: Partial<QueueConfig>;
}

export interface BackgroundService {
  /**
   * Get background image (main entry point)
   * Returns existing image from queue or fetches new one
   * Optimized for fast response: prioritizes queue over fetching new images
   *
   * @param backgroundId - Optional specific image ID to retrieve
   * @param waitUntil - Optional Cloudflare waitUntil function for async tasks
   */
  getBackground(
    backgroundId?: string,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<BackgroundResult>;

  /**
   * Get random image from queue
   */
  getRandomImage(): Promise<QueuedImage | null>;

  /**
   * Fetch new image and add to queue
   */
  fetchAndAddNewImage(): Promise<QueueOperationResult>;

  /**
   * Query specific image by ID
   */
  queryImage(imageId: string): Promise<QueuedImage | null>;

  /**
   * Check if queue is full
   */
  isQueueFull(): Promise<boolean>;

  /**
   * Cleanup expired images
   *
   * Queue cleanup: Removes all expired images from queue (logic unchanged)
   * R2 cleanup: Only deletes expired images that are not used by active share links
   *
   * @param protectedImageIds - Optional list of image IDs that should not be deleted from R2
   *                            (e.g., images used by active share links)
   */
  cleanup(protectedImageIds?: string[]): Promise<CleanupResult>;

  /**
   * Get queue statistics
   */
  getStats(): Promise<{
    queueSize: number;
    totalServed: number;
    version: string;
  }>;

  /**
   * Preload images if queue is below threshold
   * Designed to be called with waitUntil for non-blocking background execution
   * @returns Promise that resolves when preload attempt completes
   */
  preloadIfNeeded(): Promise<void>;
}

class BackgroundServiceImpl implements BackgroundService {
  private readonly kv: KVClient;
  private readonly r2: R2ImageClient;
  private readonly sourceManager: ImageSourceManager;
  private readonly fetchers: Map<string, ImageFetcher>;
  private readonly config: QueueConfig;

  constructor(serviceConfig: BackgroundServiceConfig) {
    this.kv = serviceConfig.kv;
    this.r2 = serviceConfig.r2;
    this.config = { ...DEFAULT_QUEUE_CONFIG, ...serviceConfig.queueConfig };

    // Initialize source manager
    this.sourceManager = createImageSourceManager(serviceConfig.apiKeys);

    // Initialize fetchers based on available API keys
    this.fetchers = new Map();

    if (serviceConfig.apiKeys.pexels) {
      this.fetchers.set("pexels", createPexelsFetcher(serviceConfig.apiKeys.pexels));
    }
    if (serviceConfig.apiKeys.pixabay) {
      this.fetchers.set("pixabay", createPixabayFetcher(serviceConfig.apiKeys.pixabay));
    }
    if (serviceConfig.apiKeys.unsplash) {
      this.fetchers.set("unsplash", createUnsplashFetcher(serviceConfig.apiKeys.unsplash));
    }
    this.fetchers.set("direct", createDirectFetcher());

    console.log(
      `[BackgroundService] Initialized with ${this.fetchers.size} fetchers`
    );
  }

  async getBackground(
    backgroundId?: string,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<BackgroundResult> {
    try {
      // 1. If specific backgroundId provided, try to find it
      if (backgroundId && !backgroundId.startsWith("refresh-")) {
        const existingImage = await this.queryImage(backgroundId);
        if (existingImage) {
          return {
            success: true,
            imageId: existingImage.id,
            r2Url: existingImage.r2Url,
            contentType: existingImage.contentType,
            source: "queue",
          };
        }

        // Check R2 directly if not in queue
        if (this.r2.isAvailable()) {
          const exists = await this.r2.imageExists(backgroundId);
          if (exists) {
            return {
              success: true,
              imageId: backgroundId,
              r2Url: this.r2.getImageUrl(backgroundId),
              source: "r2_direct",
            };
          }
        }
      }

      // 2. Check queue status
      const queue = await this.getQueue();
      const queueLength = queue.images.length;
      const isQueueFull = queueLength >= this.config.maxSize;

      if (isQueueFull) {
        // Queue is full: return random image from queue (fast path)
        const randomImage = await this.getRandomImage();
        if (randomImage) {
          console.log(`[BackgroundService] Queue full: returning cached image ${randomImage.id}`);
          return {
            success: true,
            imageId: randomImage.id,
            r2Url: randomImage.r2Url,
            contentType: randomImage.contentType,
            source: "queue",
          };
        }
      }

      // 3. Queue > 15: return random image + trigger async fill
      if (queueLength > QUEUE_THRESHOLD) {
        const randomImage = await this.getRandomImage();
        if (randomImage) {
          // Trigger async fill in background
          if (waitUntil) {
            waitUntil(this.fillQueueAsync());
          } else {
            // If waitUntil not available, still trigger async but don't wait
            this.fillQueueAsync().catch((err) => {
              console.error("[BackgroundService] Async fill failed:", err);
            });
          }
          console.log(
            `[BackgroundService] Queue > ${QUEUE_THRESHOLD} (${queueLength}/${this.config.maxSize}): returning cached image ${randomImage.id}, async fill triggered`
          );
          return {
            success: true,
            imageId: randomImage.id,
            r2Url: randomImage.r2Url,
            contentType: randomImage.contentType,
            source: "queue",
          };
        }
      }

      // 4. Queue ≤ 15: synchronously fetch new images (ensure freshness)
      let currentQueue = queue;
      console.log(
        `[BackgroundService] Queue ≤ ${QUEUE_THRESHOLD} (${currentQueue.images.length}/${this.config.maxSize}), fetching new images synchronously`
      );

      let lastFetchedImage: QueuedImage | null = null;
      const maxAttempts = this.config.maxSize - currentQueue.images.length;
      let attempts = 0;

      while (currentQueue.images.length < this.config.maxSize && attempts < maxAttempts) {
        attempts++;
        const result = await this.fetchAndAddNewImage();

        if (result.success && result.imageId && result.r2Url) {
          // Get the newly added image
          const newImage = await this.queryImage(result.imageId);
          if (newImage) {
            lastFetchedImage = newImage;
            // Return the first successfully fetched image immediately
            // This ensures users get fresh images without waiting for queue to fill
            // Refresh queue to get accurate count
            currentQueue = await this.getQueue();
            console.log(
              `[BackgroundService] Fetched new image ${newImage.id}, queue now at ${currentQueue.images.length}/${this.config.maxSize}`
            );
            return {
              success: true,
              imageId: newImage.id,
              r2Url: newImage.r2Url,
              contentType: newImage.contentType,
              source: "new",
            };
          }
        } else {
          // If fetch failed, break to avoid infinite loop
          console.warn(
            `[BackgroundService] Failed to fetch new image (attempt ${attempts}/${maxAttempts}): ${result.error}`
          );
          break;
        }

        // Refresh queue state for next iteration
        currentQueue = await this.getQueue();
        if (currentQueue.images.length >= this.config.maxSize) {
          break;
        }
      }

      // 5. Fallback: if we fetched at least one image, return it
      if (lastFetchedImage) {
        return {
          success: true,
          imageId: lastFetchedImage.id,
          r2Url: lastFetchedImage.r2Url,
          contentType: lastFetchedImage.contentType,
          source: "new",
        };
      }

      // 6. Final fallback: try to get from queue if fetch failed
      const randomImage = await this.getRandomImage();
      if (randomImage) {
        console.log(`[BackgroundService] Fallback: returning cached image ${randomImage.id}`);
        return {
          success: true,
          imageId: randomImage.id,
          r2Url: randomImage.r2Url,
          contentType: randomImage.contentType,
          source: "queue",
        };
      }

      return {
        success: false,
        imageId: "",
        error: "No images available and failed to fetch new image",
      };
    } catch (error) {
      console.error("[BackgroundService] Error getting background:", error);
      return {
        success: false,
        imageId: "",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async getRandomImage(): Promise<QueuedImage | null> {
    const queue = await this.getQueue();

    if (queue.images.length === 0) {
      return null;
    }

    // Random selection
    const randomIndex = Math.floor(Math.random() * queue.images.length);
    const selectedImage = queue.images[randomIndex];

    // Update access count
    selectedImage.accessCount++;
    queue.lastUpdated = Date.now();
    await this.saveQueue(queue);

    return selectedImage;
  }

  async fetchAndAddNewImage(): Promise<QueueOperationResult> {
    try {
      // Check if queue is already at capacity
      // Images are only removed when they expire, so don't add if full
      const currentQueue = await this.getQueue();
      if (currentQueue.images.length >= this.config.maxSize) {
        console.log(
          `[BackgroundService] Queue is full (${currentQueue.images.length}/${this.config.maxSize}), skipping fetch`
        );
        return {
          success: true,
          imageId: "",
          queueSize: currentQueue.images.length,
        };
      }

      // Select random source
      if (this.sourceManager.getEnabledSourceCount() === 0) {
        return {
          success: false,
          error: "No image sources available",
        };
      }

      const source = this.sourceManager.selectRandomSource();
      const fetcher = this.fetchers.get(source.type);

      if (!fetcher) {
        return {
          success: false,
          error: `No fetcher available for source type: ${source.type}`,
        };
      }

      // Fetch image
      console.log(`[BackgroundService] Fetching from ${source.name}`);
      const fetchedImage = await fetcher.fetchImage(source);

      if (!fetchedImage) {
        return {
          success: false,
          error: `Failed to fetch image from ${source.name}`,
        };
      }

      // Generate image ID
      const imageId = this.generateImageId(fetchedImage.imageUrl);

      // Check if already exists
      const queue = await this.getQueue();
      const existing = queue.images.find((img) => img.id === imageId);
      if (existing) {
        return {
          success: true,
          imageId,
          r2Url: existing.r2Url,
          queueSize: queue.images.length,
        };
      }

      // Upload to R2
      const imageBuffer = this.base64ToArrayBuffer(fetchedImage.imageData);
      const uploadResult = await this.r2.uploadImage(
        imageId,
        imageBuffer,
        fetchedImage.contentType
      );

      if (!uploadResult.success) {
        return {
          success: false,
          error: `R2 upload failed: ${uploadResult.error}`,
        };
      }

      // Add to queue
      const now = Date.now();
      const queuedImage: QueuedImage = {
        id: imageId,
        r2Url: uploadResult.r2Key, // Store R2 key instead of full URL
        contentType: fetchedImage.contentType,
        addedAt: now,
        expiry: now + this.config.ttl,
        sourceUrl: fetchedImage.imageUrl,
        accessCount: 0,
      };

      queue.images.push(queuedImage);
      queue.lastUpdated = now;
      queue.totalServed++;

      // Note: We no longer remove oldest images when over capacity.
      // Images are only removed when they expire (12 hours TTL).
      // This maximizes cache utilization and reduces server traffic.

      await this.saveQueue(queue);

      console.log(
        `[BackgroundService] Added image ${imageId} to queue (${queue.images.length}/${this.config.maxSize})`
      );

      return {
        success: true,
        imageId,
        r2Url: uploadResult.r2Key, // Return R2 key instead of full URL
        queueSize: queue.images.length,
      };
    } catch (error) {
      console.error("[BackgroundService] Error fetching new image:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async queryImage(imageId: string): Promise<QueuedImage | null> {
    const queue = await this.getQueue();
    const image = queue.images.find((img) => img.id === imageId);

    if (image && image.expiry > Date.now()) {
      // Update access count
      image.accessCount++;
      queue.lastUpdated = Date.now();
      await this.saveQueue(queue);
      return image;
    }

    return null;
  }

  async isQueueFull(): Promise<boolean> {
    const queue = await this.getQueue();
    return queue.images.length >= this.config.maxSize;
  }

  async cleanup(protectedImageIds?: string[]): Promise<CleanupResult> {
    const result: CleanupResult = {
      removedFromQueue: 0,
      removedFromR2: 0,
      freedSpace: 0,
      errors: [],
    };

    try {
      const queue = await this.getQueue();
      const now = Date.now();

      // 1. 队列清理：移除所有过期图片（逻辑不变）
      const validImages = queue.images.filter((img) => img.expiry > now);
      const expiredImages = queue.images.filter((img) => img.expiry <= now);

      if (expiredImages.length > 0) {
        queue.images = validImages;
        queue.lastUpdated = now;
        await this.saveQueue(queue);
        result.removedFromQueue = expiredImages.length;

        // 2. R2 清理：只删除未被使用的过期图片
        let imagesToDeleteFromR2 = expiredImages;
        if (protectedImageIds && protectedImageIds.length > 0) {
          const protectedSet = new Set(protectedImageIds);
          imagesToDeleteFromR2 = expiredImages.filter(
            (img) => !protectedSet.has(img.id)
          );
        }

        // 3. 从 R2 删除未被使用的过期图片
        if (imagesToDeleteFromR2.length > 0) {
          const deletePromises = imagesToDeleteFromR2.map((img) =>
            this.r2.deleteImage(`images/${img.id}`).catch((err) => {
              result.errors.push(`Failed to delete ${img.id}: ${err}`);
              return false;
            })
          );
          const deleteResults = await Promise.all(deletePromises);
          result.removedFromR2 = deleteResults.filter(Boolean).length;
        }
      }

      console.log(
        `[BackgroundService] Cleanup: removed ${result.removedFromQueue} from queue, ${result.removedFromR2} from R2`
      );

      return result;
    } catch (error) {
      result.errors.push(`Cleanup failed: ${error}`);
      return result;
    }
  }

  async getStats(): Promise<{
    queueSize: number;
    totalServed: number;
    version: string;
  }> {
    const queue = await this.getQueue();
    return {
      queueSize: queue.images.length,
      totalServed: queue.totalServed,
      version: queue.version,
    };
  }

  /**
   * Preload images if queue is below threshold
   *
   * @deprecated Queue is now filled synchronously in getBackground() method.
   * This method is kept for API compatibility but does nothing.
   */
  async preloadIfNeeded(): Promise<void> {
    // No-op: queue is now filled synchronously in getBackground()
    // This ensures users always get fresh images when queue has capacity
    // The method is kept for backward compatibility with existing API routes
  }

  /**
   * Asynchronously fill queue to maxSize
   * Uses optimistic concurrency control: checks queue state before each fetch
   * Relies on fetchAndAddNewImage() for idempotency checks (image ID deduplication)
   */
  private async fillQueueAsync(): Promise<void> {
    try {
      // Loop until queue is full
      while (true) {
        // Optimistic check: re-read queue state before each iteration
        const currentQueue = await this.getQueue();
        if (currentQueue.images.length >= this.config.maxSize) {
          console.log(
            `[BackgroundService] Async fill: queue is full (${currentQueue.images.length}/${this.config.maxSize}), stopping`
          );
          break;
        }

        // Fetch and add new image (has built-in idempotency check)
        const result = await this.fetchAndAddNewImage();

        if (!result.success) {
          // If fetch failed, log and continue (don't break, allow retry on next iteration)
          console.warn(
            `[BackgroundService] Async fill: failed to fetch image: ${result.error}`
          );
          // Small delay before retry to avoid rapid failures
          await new Promise((resolve) => setTimeout(resolve, 100));
        } else if (result.imageId) {
          console.log(
            `[BackgroundService] Async fill: added image ${result.imageId}, queue now at ${result.queueSize}/${this.config.maxSize}`
          );
        }
      }
    } catch (error) {
      // Silently fail - don't affect main request
      console.error("[BackgroundService] Async fill error:", error);
    }
  }

  // Private methods

  private async getQueue(): Promise<ImageCacheQueue> {
    try {
      const queue = await this.kv.get<ImageCacheQueue>(this.config.kvKey);

      if (!queue) {
        return this.createEmptyQueue();
      }

      // Auto-clean expired images
      const now = Date.now();
      const validImages = queue.images.filter((img) => img.expiry > now);

      if (validImages.length !== queue.images.length) {
        console.log(
          `[BackgroundService] Auto-cleaned ${
            queue.images.length - validImages.length
          } expired images`
        );
        queue.images = validImages;
        queue.lastUpdated = now;
        await this.saveQueue(queue);
      }

      return queue;
    } catch (error) {
      console.error("[BackgroundService] Error getting queue:", error);
      return this.createEmptyQueue();
    }
  }

  private async saveQueue(queue: ImageCacheQueue): Promise<void> {
    await this.kv.set(this.config.kvKey, queue, {
      expirationTtl: Math.ceil(this.config.ttl / 1000) + 86400, // TTL + 1 day buffer
    });
  }

  private createEmptyQueue(): ImageCacheQueue {
    return {
      images: [],
      lastUpdated: Date.now(),
      version: "2.0",
      totalServed: 0,
    };
  }

  private generateImageId(url: string): string {
    // Simple hash function for URL
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      const char = url.charCodeAt(i);
      hash = ((hash << 5) - hash + char) & 0xffffffff;
    }
    const timestamp = Date.now().toString(36);
    return `bg_${Math.abs(hash).toString(36)}_${timestamp}`;
  }

  private base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
}

/**
 * Factory function for dependency injection
 */
export function createBackgroundService(
  config: BackgroundServiceConfig
): BackgroundService {
  return new BackgroundServiceImpl(config);
}

