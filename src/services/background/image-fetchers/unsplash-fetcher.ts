/**
 * Unsplash Image Fetcher
 *
 * Fetches high-quality images from Unsplash API.
 * https://unsplash.com/documentation
 */

import type { ImageSource, FetchedImage } from "@/types";
import { BaseFetcher, type ImageFetcher } from "./base-fetcher";

interface UnsplashPhoto {
  id: string;
  description: string | null;
  alt_description: string | null;
  urls: {
    raw: string;
    full: string;
    regular: string;
    small: string;
    thumb: string;
  };
  user: {
    name: string;
    links: {
      html: string;
    };
  };
  tags?: Array<{ title: string }>;
}

interface UnsplashSearchResponse {
  results: UnsplashPhoto[];
  total: number;
}

export class UnsplashFetcher extends BaseFetcher {
  private readonly baseUrl = "https://api.unsplash.com";

  async fetchImage(source: ImageSource): Promise<FetchedImage | null> {
    if (!this.isAvailable()) {
      console.warn("[Unsplash] Access key not available");
      return null;
    }

    try {
      const photos = await this.searchPhotos(source);
      if (!photos || photos.length === 0) {
        console.warn("[Unsplash] No photos returned");
        return null;
      }

      // Filter natural content
      const excludeKeywords = [
        ...this.getDefaultExcludeKeywords(),
        ...(source.config?.exclude_keywords || []),
      ];
      const filteredPhotos = this.filterNaturalContent(photos, excludeKeywords);

      const photosToUse = filteredPhotos.length > 0 ? filteredPhotos : photos;
      const randomPhoto =
        photosToUse[Math.floor(Math.random() * photosToUse.length)];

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
          photographer: randomPhoto.user.name,
          photographerUrl: randomPhoto.user.links.html,
          unsplashId: randomPhoto.id,
          sourceType: "unsplash",
        },
      };
    } catch (error) {
      console.error(`[Unsplash] Error fetching image:`, error);
      return null;
    }
  }

  private async searchPhotos(source: ImageSource): Promise<UnsplashPhoto[]> {
    const config = source.config || {};

    // Build natural theme query
    const keywords = config.keywords || [
      "nature",
      "landscape",
      "forest",
      "mountain",
      "ocean",
    ];
    const query = this.selectRandomKeywords(keywords, 1, 2).join(" ");

    const params = new URLSearchParams({
      query,
      per_page: String(config.per_page || 25),
      orientation: config.orientation || "portrait",
      order_by: config.order || "relevant",
      content_filter: "high",
    });

    console.log(`[Unsplash] Fetching with query: ${query}`);

    const response = await fetch(`${this.baseUrl}/search/photos?${params}`, {
      signal: AbortSignal.timeout(this.timeout),
      headers: {
        Authorization: `Client-ID ${this.apiKey}`,
        "Accept-Version": "v1",
        "User-Agent": "gitportrait-app/2.0",
      },
    });

    if (!response.ok) {
      throw new Error(`Unsplash API error: ${response.status}`);
    }

    const data = (await response.json()) as UnsplashSearchResponse;
    return data.results || [];
  }

  private filterNaturalContent(
    photos: UnsplashPhoto[],
    excludeKeywords: string[]
  ): UnsplashPhoto[] {
    return photos.filter((photo) => {
      const description = (photo.description || "").toLowerCase();
      const altDescription = (photo.alt_description || "").toLowerCase();
      const tags = (photo.tags || [])
        .map((tag) => tag.title.toLowerCase())
        .join(" ");

      const allText = `${description} ${altDescription} ${tags}`;
      return !this.hasExcludedContent(allText, excludeKeywords);
    });
  }

  private selectImageUrl(photo: UnsplashPhoto, size: string): string {
    switch (size) {
      case "large":
        return photo.urls.full || photo.urls.regular;
      case "medium":
        return photo.urls.regular || photo.urls.small;
      case "small":
        return photo.urls.small || photo.urls.thumb;
      default:
        return photo.urls.regular;
    }
  }
}

/**
 * Factory function for dependency injection
 */
export function createUnsplashFetcher(apiKey: string): ImageFetcher {
  return new UnsplashFetcher(apiKey);
}

