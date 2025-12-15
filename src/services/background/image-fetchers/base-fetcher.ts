/**
 * Base Image Fetcher
 *
 * Abstract base class for all image fetchers.
 * Provides common functionality for fetching images from external APIs.
 *
 * Design:
 * - No process.env access - API keys passed via constructor
 * - Cloudflare Workers compatible - uses Uint8Array instead of Buffer
 * - Factory function pattern for dependency injection
 */

import type { ImageSource, FetchedImage } from "@/types";

/**
 * Image fetcher interface
 */
export interface ImageFetcher {
  /**
   * Fetch an image from the configured source
   * @param source - Image source configuration
   * @returns Fetched image data or null if failed
   */
  fetchImage(source: ImageSource): Promise<FetchedImage | null>;

  /**
   * Check if the fetcher is available (has valid API key)
   */
  isAvailable(): boolean;
}

/**
 * Base implementation with common functionality
 */
export abstract class BaseFetcher implements ImageFetcher {
  protected readonly apiKey: string;
  protected readonly timeout: number;

  constructor(apiKey: string, timeout: number = 8000) {
    this.apiKey = apiKey;
    this.timeout = timeout;
  }

  abstract fetchImage(source: ImageSource): Promise<FetchedImage | null>;

  isAvailable(): boolean {
    return !!this.apiKey;
  }

  /**
   * Download image from URL and return as base64
   * Compatible with Cloudflare Workers (no Buffer)
   */
  protected async downloadImage(
    url: string,
    headers?: Record<string, string>
  ): Promise<{ data: string; contentType: string } | null> {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(this.timeout + 2000),
        headers: {
          "User-Agent": "gitportrait-app/2.0",
          ...headers,
        },
      });

      if (!response.ok) {
        console.error(`Failed to download image: ${response.status}`);
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      const contentType = response.headers.get("content-type") || "image/jpeg";

      // Convert ArrayBuffer to base64 (Cloudflare Workers compatible)
      const base64 = this.arrayBufferToBase64(arrayBuffer);

      return { data: base64, contentType };
    } catch (error) {
      console.error("Error downloading image:", error);
      return null;
    }
  }

  /**
   * Convert ArrayBuffer to base64 string (Cloudflare Workers compatible)
   */
  protected arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  /**
   * Select random keywords from a list
   */
  protected selectRandomKeywords(
    keywords: string[],
    min: number,
    max: number
  ): string[] {
    const count = Math.floor(Math.random() * (max - min + 1)) + min;
    const shuffled = [...keywords].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, count);
  }

  /**
   * Filter content to exclude unwanted keywords
   */
  protected hasExcludedContent(
    text: string,
    excludeKeywords: string[]
  ): boolean {
    const lowerText = text.toLowerCase();
    return excludeKeywords.some((keyword) => lowerText.includes(keyword));
  }

  /**
   * Default exclude keywords for natural content
   */
  protected getDefaultExcludeKeywords(): string[] {
    return [
      "person",
      "people",
      "human",
      "face",
      "portrait",
      "man",
      "woman",
      "child",
      "family",
      "crowd",
      "business",
      "fashion",
      "sport",
    ];
  }
}
