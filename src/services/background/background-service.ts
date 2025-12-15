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
const DEFAULT_QUEUE_CONFIG: QueueConfig = {
  maxSize: 50,
  ttl: 7 * 24 * 60 * 60 * 1000, // 7 days
  kvKey: "background_image_queue",
};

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
   */
  getBackground(backgroundId?: string): Promise<BackgroundResult>;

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
   */
  cleanup(): Promise<CleanupResult>;

  /**
   * Get queue statistics
   */
  getStats(): Promise<{
    queueSize: number;
    totalServed: number;
    version: string;
  }>;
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

  async getBackground(backgroundId?: string): Promise<BackgroundResult> {
    try {
      // If backgroundId provided, try to find it in queue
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

      // Try to get random image from queue
      const isFull = await this.isQueueFull();

      if (!isFull) {
        // Queue not full, try to add new image
        const newImage = await this.fetchAndAddNewImage();
        if (newImage.success && newImage.imageId && newImage.r2Url) {
          return {
            success: true,
            imageId: newImage.imageId,
            r2Url: newImage.r2Url,
            source: "new",
          };
        }
      }

      // Get random image from queue
      const randomImage = await this.getRandomImage();
      if (randomImage) {
        return {
          success: true,
          imageId: randomImage.id,
          r2Url: randomImage.r2Url,
          contentType: randomImage.contentType,
          source: "queue",
        };
      }

      // Queue empty, must fetch new image
      const newImage = await this.fetchAndAddNewImage();
      if (newImage.success && newImage.imageId && newImage.r2Url) {
        return {
          success: true,
          imageId: newImage.imageId,
          r2Url: newImage.r2Url,
          source: "new",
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
        r2Url: uploadResult.publicUrl,
        contentType: fetchedImage.contentType,
        addedAt: now,
        expiry: now + this.config.ttl,
        sourceUrl: fetchedImage.imageUrl,
        accessCount: 0,
      };

      queue.images.push(queuedImage);
      queue.lastUpdated = now;
      queue.totalServed++;

      // Remove oldest if over capacity
      if (queue.images.length > this.config.maxSize) {
        const removed = queue.images.shift();
        if (removed) {
          // Async cleanup of R2 image
          this.r2.deleteImage(`images/${removed.id}`).catch((err) => {
            console.error(`Failed to delete old image ${removed.id}:`, err);
          });
        }
      }

      await this.saveQueue(queue);

      console.log(
        `[BackgroundService] Added image ${imageId} to queue (${queue.images.length}/${this.config.maxSize})`
      );

      return {
        success: true,
        imageId,
        r2Url: uploadResult.publicUrl,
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

  async cleanup(): Promise<CleanupResult> {
    const result: CleanupResult = {
      removedFromQueue: 0,
      removedFromR2: 0,
      freedSpace: 0,
      errors: [],
    };

    try {
      const queue = await this.getQueue();
      const now = Date.now();

      // Separate valid and expired images
      const validImages = queue.images.filter((img) => img.expiry > now);
      const expiredImages = queue.images.filter((img) => img.expiry <= now);

      if (expiredImages.length > 0) {
        // Update queue
        queue.images = validImages;
        queue.lastUpdated = now;
        await this.saveQueue(queue);
        result.removedFromQueue = expiredImages.length;

        // Delete from R2 in parallel
        const deletePromises = expiredImages.map((img) =>
          this.r2.deleteImage(`images/${img.id}`).catch((err) => {
            result.errors.push(`Failed to delete ${img.id}: ${err}`);
            return false;
          })
        );

        const deleteResults = await Promise.all(deletePromises);
        result.removedFromR2 = deleteResults.filter(Boolean).length;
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

