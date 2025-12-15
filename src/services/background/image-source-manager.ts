/**
 * Image Source Manager
 *
 * Manages image sources and selects sources based on weighted random algorithm.
 * Uses dependency injection pattern - API keys passed via factory function.
 */

import type { ImageSource, ImageApiKeys } from "@/types";
import { IMAGE_SOURCES } from "@/constants/image-source";

export interface ImageSourceManager {
  /**
   * Select a random source based on weights
   */
  selectRandomSource(): ImageSource;

  /**
   * Get all enabled sources
   */
  getEnabledSources(): ImageSource[];

  /**
   * Get sources by type
   */
  getSourcesByType(
    type: "direct" | "pexels" | "pixabay" | "unsplash"
  ): ImageSource[];

  /**
   * Get enabled source count
   */
  getEnabledSourceCount(): number;
}

class ImageSourceManagerImpl implements ImageSourceManager {
  private sources: ImageSource[];

  constructor(apiKeys: ImageApiKeys) {
    // Filter sources based on available API keys
    this.sources = IMAGE_SOURCES.filter((source) => {
      if (!source.enabled) return false;

      switch (source.type) {
        case "pexels":
          return !!apiKeys.pexels;
        case "pixabay":
          return !!apiKeys.pixabay;
        case "unsplash":
          return !!apiKeys.unsplash;
        case "direct":
          return true; // Direct sources don't need API keys
        default:
          return false;
      }
    });

    console.log(
      `[ImageSourceManager] Initialized with ${this.sources.length} enabled sources:`,
      this.sources.map((s) => s.name).join(", ")
    );
  }

  selectRandomSource(): ImageSource {
    if (this.sources.length === 0) {
      throw new Error("No enabled image sources available");
    }

    // Calculate total weight
    const totalWeight = this.sources.reduce((sum, s) => sum + s.weight, 0);

    // Weighted random selection
    let random = Math.random() * totalWeight;

    for (const source of this.sources) {
      random -= source.weight;
      if (random <= 0) {
        console.log(`[ImageSourceManager] Selected source: ${source.name}`);
        return source;
      }
    }

    // Fallback to first source
    return this.sources[0];
  }

  getEnabledSources(): ImageSource[] {
    return [...this.sources];
  }

  getSourcesByType(
    type: "direct" | "pexels" | "pixabay" | "unsplash"
  ): ImageSource[] {
    return this.sources.filter((source) => source.type === type);
  }

  getEnabledSourceCount(): number {
    return this.sources.length;
  }
}

/**
 * Factory function for dependency injection
 *
 * @param apiKeys - API keys for each image source
 * @returns ImageSourceManager instance
 */
export function createImageSourceManager(
  apiKeys: ImageApiKeys
): ImageSourceManager {
  return new ImageSourceManagerImpl(apiKeys);
}
