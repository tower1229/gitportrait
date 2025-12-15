/**
 * Direct Image Fetcher
 *
 * Fetches images directly from a URL (e.g., bimg.cc random API).
 * No API key required.
 */

import type { ImageSource, FetchedImage } from "@/types";
import { BaseFetcher, type ImageFetcher } from "./base-fetcher";

export class DirectFetcher extends BaseFetcher {
  constructor() {
    // No API key required for direct fetcher
    super("", 10000);
  }

  isAvailable(): boolean {
    // Direct fetcher is always available
    return true;
  }

  async fetchImage(source: ImageSource): Promise<FetchedImage | null> {
    try {
      console.log(`[Direct] Fetching from: ${source.url}`);

      // Fetch the image directly
      const response = await fetch(source.url, {
        signal: AbortSignal.timeout(this.timeout),
        headers: {
          "User-Agent": "gitportrait-app/2.0",
        },
        redirect: "follow",
      });

      if (!response.ok) {
        console.error(`[Direct] Failed to fetch: ${response.status}`);
        return null;
      }

      // Get final URL after redirects
      const finalUrl = response.url;
      const contentType = response.headers.get("content-type") || "image/jpeg";

      // Download image data
      const arrayBuffer = await response.arrayBuffer();
      const base64 = this.arrayBufferToBase64(arrayBuffer);

      return {
        imageUrl: finalUrl,
        imageData: base64,
        contentType,
        sourceId: source.id,
        metadata: {
          sourceType: "direct",
        },
      };
    } catch (error) {
      console.error(`[Direct] Error fetching image:`, error);
      return null;
    }
  }
}

/**
 * Factory function for dependency injection
 */
export function createDirectFetcher(): ImageFetcher {
  return new DirectFetcher();
}

