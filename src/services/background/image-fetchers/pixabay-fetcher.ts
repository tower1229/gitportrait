/**
 * Pixabay Image Fetcher
 *
 * Fetches high-quality images from Pixabay API with rate limiting.
 * https://pixabay.com/api/docs/
 */

import type { ImageSource, FetchedImage } from "@/types";
import { BaseFetcher, type ImageFetcher } from "./base-fetcher";

interface PixabayPhoto {
  id: number;
  user: string;
  user_id: number;
  tags: string;
  previewURL: string;
  webformatURL: string;
  largeImageURL: string;
}

interface PixabayResponse {
  hits: PixabayPhoto[];
  total: number;
}

/**
 * Simple rate limiter for Pixabay API (100 requests per minute)
 */
class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly maxRequests = 100;
  private readonly windowMs = 60000;

  constructor() {
    this.tokens = this.maxRequests;
    this.lastRefill = Date.now();
  }

  async acquire(): Promise<void> {
    this.refill();

    if (this.tokens <= 0) {
      const waitTime = this.windowMs - (Date.now() - this.lastRefill);
      if (waitTime > 0) {
        console.log(`[Pixabay] Rate limit wait: ${waitTime}ms`);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        this.refill();
      }
    }

    this.tokens = Math.max(0, this.tokens - 1);
  }

  private refill(): void {
    const now = Date.now();
    if (now - this.lastRefill >= this.windowMs) {
      this.tokens = this.maxRequests;
      this.lastRefill = now;
    }
  }
}

export class PixabayFetcher extends BaseFetcher {
  private rateLimiter = new RateLimiter();

  async fetchImage(source: ImageSource): Promise<FetchedImage | null> {
    if (!this.isAvailable()) {
      console.warn("[Pixabay] API key not available");
      return null;
    }

    try {
      await this.rateLimiter.acquire();

      const photos = await this.fetchPhotos(source);
      if (!photos || photos.length === 0) {
        console.warn("[Pixabay] No photos returned");
        return null;
      }

      // Filter natural content based on tags
      const excludeKeywords = [
        ...this.getDefaultExcludeKeywords(),
        ...(source.config?.exclude_keywords || []),
      ];
      const filteredPhotos = photos.filter(
        (photo) => !this.hasExcludedContent(photo.tags || "", excludeKeywords)
      );

      const photosToUse = filteredPhotos.length > 0 ? filteredPhotos : photos;
      const randomPhoto =
        photosToUse[Math.floor(Math.random() * photosToUse.length)];

      const imageUrl = this.selectImageUrl(
        randomPhoto,
        source.config?.size || "large"
      );

      await this.rateLimiter.acquire();
      const imageData = await this.downloadImage(imageUrl);
      if (!imageData) {
        return null;
      }

      return {
        imageUrl,
        imageData: imageData.data,
        contentType: "image/jpeg",
        sourceId: source.id,
        metadata: {
          photographer: randomPhoto.user,
          photographerUrl: `https://pixabay.com/users/${randomPhoto.user}-${randomPhoto.user_id}/`,
          sourceType: "pixabay",
        },
      };
    } catch (error) {
      console.error(`[Pixabay] Error fetching image:`, error);
      return null;
    }
  }

  private async fetchPhotos(source: ImageSource): Promise<PixabayPhoto[]> {
    const config = source.config || {};

    // Build search query
    const keywords = config.keywords || [
      "nature",
      "landscape",
      "forest",
      "mountain",
    ];
    const searchQuery = this.selectRandomKeywords(keywords, 1, 2).join(" ");

    const params = new URLSearchParams({
      key: this.apiKey,
      q: searchQuery,
      image_type: config.image_type || "photo",
      orientation: this.mapOrientation(config.orientation || "portrait"),
      category: config.category || "nature",
      min_width: String(config.min_width || 1080),
      min_height: String(config.min_height || 1920),
      safesearch: String(config.safesearch !== false),
      order: config.order || "popular",
      per_page: String(Math.min(config.per_page || 20, 200)),
    });

    console.log(`[Pixabay] Fetching with query: ${searchQuery}`);

    const response = await fetch(`${source.url}?${params}`, {
      signal: AbortSignal.timeout(this.timeout),
      headers: {
        "User-Agent": "gitportrait-app/2.0",
      },
    });

    if (!response.ok) {
      throw new Error(`Pixabay API error: ${response.status}`);
    }

    const data = (await response.json()) as PixabayResponse;
    return data.hits || [];
  }

  private mapOrientation(orientation: string): string {
    switch (orientation) {
      case "landscape":
        return "horizontal";
      case "portrait":
        return "vertical";
      case "square":
        return "all";
      default:
        return "vertical";
    }
  }

  private selectImageUrl(photo: PixabayPhoto, size: string): string {
    switch (size) {
      case "large":
        return photo.largeImageURL || photo.webformatURL;
      case "medium":
        return photo.webformatURL;
      case "small":
        return photo.previewURL;
      default:
        return photo.largeImageURL || photo.webformatURL;
    }
  }
}

/**
 * Factory function for dependency injection
 */
export function createPixabayFetcher(apiKey: string): ImageFetcher {
  return new PixabayFetcher(apiKey);
}

