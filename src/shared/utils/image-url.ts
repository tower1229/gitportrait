/**
 * Image URL utilities
 *
 * Utilities for handling image URLs in the R2 Worker proxy migration.
 * Supports both legacy full URLs and new R2 key format.
 */

/**
 * Extract R2 key from a full URL or return the key if already in key format
 *
 * @param imageUrl - Full URL (e.g., https://pub-xxx.r2.dev/ai-portraits/...) or R2 key (e.g., ai-portraits/user123/2025/12/portrait.png)
 * @returns R2 key or null if extraction fails
 */
export function extractR2Key(imageUrl: string): string | null {
  try {
    // Remove surrounding quotes if present
    let cleanedUrl = imageUrl.trim();
    if (
      (cleanedUrl.startsWith('"') && cleanedUrl.endsWith('"')) ||
      (cleanedUrl.startsWith("'") && cleanedUrl.endsWith("'"))
    ) {
      cleanedUrl = cleanedUrl.slice(1, -1);
    }

    // If already in R2 key format (doesn't contain ://), return as-is
    if (!cleanedUrl.includes("://")) {
      return cleanedUrl;
    }

    // Parse full URL and extract pathname
    const url = new URL(cleanedUrl);
    const r2Key = url.pathname.substring(1); // Remove leading slash

    // Validate key format
    // Portrait images should start with "ai-portraits/"
    // Background images should start with "images/"
    if (
      !r2Key.startsWith("ai-portraits/") &&
      !r2Key.startsWith("images/")
    ) {
      console.warn(`[extractR2Key] Invalid R2 key format: ${r2Key}`);
      return null;
    }

    return r2Key;
  } catch (error) {
    console.error(`[extractR2Key] Failed to parse URL: ${imageUrl}`, error);
    return null;
  }
}

/**
 * Format portrait image URL to proxy endpoint URL
 *
 * Converts R2 key or full URL to proxy endpoint URL format:
 * /api/ai/portrait/view/{portraitId}
 *
 * @param imageUrl - Full URL, R2 key, or proxy endpoint URL
 * @param portraitId - Portrait ID for building proxy URL
 * @returns Proxy endpoint URL or undefined if imageUrl is empty
 */
export function formatPortraitImageUrl(
  imageUrl: string | null,
  portraitId: string
): string | undefined {
  if (!imageUrl) {
    return undefined;
  }

  // If already a proxy endpoint URL, return as-is
  if (imageUrl.startsWith("/api/")) {
    return imageUrl;
  }

  // Convert to proxy endpoint URL
  return `/api/ai/portrait/view/${portraitId}`;
}

