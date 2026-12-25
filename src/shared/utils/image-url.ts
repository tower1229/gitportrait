/**
 * Image URL & media safety utilities
 *
 * Utilities for handling image URLs, R2 key allowlisting, and raster image
 * MIME/magic-byte validation in the R2 Worker proxy.
 */

export type SafePortraitMimeType = "image/png" | "image/jpeg" | "image/webp";
export type SafePortraitExt = "png" | "jpg" | "webp";

export function isAllowedR2Key(r2Key: string): boolean {
  if (
    !r2Key ||
    r2Key.includes("\\") ||
    /\p{Cc}/u.test(r2Key)
  ) {
    return false;
  }
  if (!r2Key.startsWith("ai-portraits/") && !r2Key.startsWith("images/")) {
    return false;
  }
  const segments = r2Key.split("/");
  return segments.every(
    (segment) => segment.length > 0 && segment !== "." && segment !== ".."
  );
}

export function normalizeSafeImageMimeType(
  raw: string | null | undefined
): SafePortraitMimeType | null {
  if (!raw) return null;
  const base = raw.split(";")[0]?.trim().toLowerCase();
  if (base === "image/png") return "image/png";
  if (base === "image/jpeg" || base === "image/jpg") return "image/jpeg";
  if (base === "image/webp") return "image/webp";
  return null;
}

export function detectSafeRasterImage(
  bytes: Uint8Array
): { mimeType: SafePortraitMimeType; ext: SafePortraitExt } | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }
  return null;
}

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

    // Bare R2 key format (doesn't contain ://): enforce the same prefix & traversal rules
    if (!cleanedUrl.includes("://")) {
      if (!isAllowedR2Key(cleanedUrl)) {
        console.warn(`[extractR2Key] Invalid R2 key format: ${cleanedUrl}`);
        return null;
      }
      return cleanedUrl;
    }

    // Parse full URL and extract pathname
    const url = new URL(cleanedUrl);
    const r2Key = url.pathname.substring(1); // Remove leading slash

    if (!isAllowedR2Key(r2Key)) {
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

