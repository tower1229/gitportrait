/**
 * Pexels Image Fetcher
 *
 * Fetches high-quality images from Pexels API.
 * https://www.pexels.com/api/documentation/
 */

import type { ImageSource, FetchedImage } from "@/types";
import { BaseFetcher, type ImageFetcher } from "./base-fetcher";

interface PexelsPhoto {
  id: number;
  photographer: string;
  photographer_url: string;
  alt: string;
  src: {
    original: string;
    large2x: string;
    large: string;
    medium: string;
    small: string;
  };
}

interface PexelsResponse {
  photos: PexelsPhoto[];
  total_results: number;
}

export class PexelsFetcher extends BaseFetcher {
  async fetchImage(source: ImageSource): Promise<FetchedImage | null> {
    if (!this.isAvailable()) {
      console.warn("[Pexels] API key not available");
      return null;
    }

    try {
      const photos = await this.fetchPhotos(source);
      if (!photos || photos.length === 0) {
        console.warn("[Pexels] No photos returned");
        return null;
      }

      // Filter natural content
      const excludeKeywords = [
        ...this.getDefaultExcludeKeywords(),
        ...(source.config?.exclude_keywords || []),
      ];
      const filteredPhotos = photos.filter(
        (photo) => !this.hasExcludedContent(photo.alt || "", excludeKeywords)
      );

      const photosToUse = filteredPhotos.length > 0 ? filteredPhotos : photos;
      const randomPhoto =
        photosToUse[Math.floor(Math.random() * photosToUse.length)];

      // Select image URL based on size config
      const imageUrl = this.selectImageUrl(
        randomPhoto,
        source.config?.size || "large"
      );

      const imageData = await this.downloadImage(imageUrl);
      if (!imageData) {
        return null;
      }

      return {
        imageUrl,
        imageData: imageData.data,
        contentType: imageData.contentType,
        sourceId: source.id,
        metadata: {
          photographer: randomPhoto.photographer,
          photographerUrl: randomPhoto.photographer_url,
          pexelsId: randomPhoto.id,
          sourceType: "pexels",
        },
      };
    } catch (error) {
      console.error(`[Pexels] Error fetching image:`, error);
      return null;
    }
  }

  private async fetchPhotos(source: ImageSource): Promise<PexelsPhoto[]> {
    const params = new URLSearchParams({
      per_page: String(source.config?.per_page || 25),
      orientation: source.config?.orientation || "portrait",
    });

    const response = await fetch(`${source.url}?${params}`, {
      signal: AbortSignal.timeout(this.timeout),
      headers: {
        Authorization: this.apiKey,
        "User-Agent": "gitportrait-app/2.0",
      },
    });

    if (!response.ok) {
      throw new Error(`Pexels API error: ${response.status}`);
    }

    const data = (await response.json()) as PexelsResponse;
    return data.photos || [];
  }

  private selectImageUrl(photo: PexelsPhoto, size: string): string {
    switch (size) {
      case "large":
        return photo.src.large2x || photo.src.large;
      case "medium":
        return photo.src.medium;
      case "small":
        return photo.src.small;
      default:
        return photo.src.large;
    }
  }
}

/**
 * Factory function for dependency injection
 */
export function createPexelsFetcher(apiKey: string): ImageFetcher {
  return new PexelsFetcher(apiKey);
}

