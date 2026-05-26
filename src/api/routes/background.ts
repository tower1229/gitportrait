/**
 * Background Image API Routes
 *
 * Provides background image endpoints with:
 * - Random image selection from multiple sources
 * - R2 storage with same-origin URLs (for screenshot compatibility)
 * - Queue management and cleanup
 *
 * @see docs/design/background-image-service.md
 */

import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "@/shared/types/platform/bindings";
import { errorResponse, HttpStatus } from "../utils/response";
import { createKVClient } from "@/services/cloudflare/kv-service";
import { createR2Client } from "@/services/cloudflare/r2";
import { createBackgroundService } from "@/services/background";
import { drizzle } from "drizzle-orm/d1";
import { shareLinks } from "../../services/db/schema";
import type { ImageCacheQueue } from "@/shared/types";
import { inArray, and, gt, eq, isNotNull, sql } from "drizzle-orm";

const background = new Hono<{ Bindings: Bindings }>();

// =============================================================================
// Development fallback - SVG mock images
// =============================================================================

const DEV_GRADIENTS = [
  { start: "#667eea", end: "#764ba2" },
  { start: "#f093fb", end: "#f5576c" },
  { start: "#4facfe", end: "#00f2fe" },
  { start: "#a8edea", end: "#fed6e3" },
  { start: "#43e97b", end: "#38f9d7" },
  { start: "#6a11cb", end: "#2575fc" },
  { start: "#ff0844", end: "#ffb199" },
  { start: "#00c6fb", end: "#005bea" },
];

function generateMockImage(imageId: string): string {
  const hash = imageId.split("").reduce((a, b) => {
    a = ((a << 5) - a + b.charCodeAt(0)) & 0xffffffff;
    return a;
  }, 0);

  const gradientIndex = Math.abs(hash) % DEV_GRADIENTS.length;
  const gradient = DEV_GRADIENTS[gradientIndex];

  const patterns: string[] = [];
  const count = 5 + (Math.abs(hash) % 3);
  for (let i = 0; i < count; i++) {
    const x = Math.abs(hash * (i + 1)) % 1920;
    const y = Math.abs(hash * (i + 2)) % 1080;
    const size = 20 + (Math.abs(hash * (i + 3)) % 60);
    const opacity = 0.05 + (Math.abs(hash * (i + 4)) % 10) / 100;
    patterns.push(
      `<circle cx="${x}" cy="${y}" r="${size}" fill="rgba(255,255,255,${opacity})" />`
    );
  }

  return `
    <svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color:${gradient.start};stop-opacity:1" />
          <stop offset="100%" style="stop-color:${gradient.end};stop-opacity:1" />
        </linearGradient>
        <radialGradient id="radial1" cx="50%" cy="50%" r="50%">
          <stop offset="0%" style="stop-color:rgba(255,255,255,0.1);stop-opacity:1" />
          <stop offset="100%" style="stop-color:rgba(255,255,255,0);stop-opacity:1" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#grad1)" />
      ${patterns.join("")}
      <circle cx="960" cy="540" r="400" fill="url(#radial1)" />
      <text x="50%" y="40%" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="72" font-weight="bold">
        GitPortrait
      </text>
      <text x="50%" y="52%" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="Arial, sans-serif" font-size="32">
        Development Background
      </text>
      <text x="50%" y="65%" text-anchor="middle" fill="rgba(255,255,255,0.7)" font-family="Arial, sans-serif" font-size="18">
        Image ID: ${imageId.substring(0, 8)}...
      </text>
    </svg>
  `.trim();
}

function returnMockImage(imageId: string, cacheSeconds: number = 300) {
  const svg = generateMockImage(imageId);
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": `public, max-age=${cacheSeconds}`,
      "Image-Id": imageId,
    },
  });
}

// =============================================================================
// Public Routes
// =============================================================================

/**
 * GET /api/background
 *
 * Get a background image. Returns:
 * - 302 redirect to R2 URL if image available
 * - SVG mock image if no image sources configured
 *
 * Query params:
 * - backgroundId: Specific image ID to retrieve
 * - refresh-*: Prefix to force new image selection
 */
background.get("/", optionalAuthMiddleware, async (c) => {
  const backgroundIdParam = c.req.query("backgroundId");
  const refreshParam = c.req.query("refresh");
  // Check for refresh request: either from query param or backgroundId prefix
  const isRefreshRequest = refreshParam === "true" || backgroundIdParam?.startsWith("refresh-");
  const backgroundId = isRefreshRequest ? undefined : backgroundIdParam;

  try {
    // Check if any image API keys are configured
    const hasApiKeys =
      c.env.PEXELS_API_KEY || c.env.PIXABAY_API_KEY || c.env.UNSPLASH_ACCESS_KEY;

    // If no API keys and no R2, return mock
    if (!hasApiKeys && !c.env.R2) {
      const imageId = backgroundId || crypto.randomUUID().slice(0, 8);
      console.log("[Background] No API keys or R2 configured, returning mock");
      return returnMockImage(imageId);
    }

    // Create background service
    const kvClient = createKVClient(c.env.KV);
    const r2Client = createR2Client(c.env.R2, {
      publicUrl: c.env.R2_PUBLIC_URL,
    });

    const service = createBackgroundService({
      kv: kvClient,
      r2: r2Client,
      apiKeys: {
        pexels: c.env.PEXELS_API_KEY,
        pixabay: c.env.PIXABAY_API_KEY,
        unsplash: c.env.UNSPLASH_ACCESS_KEY,
      },
    });

    // Get background with waitUntil for async queue filling
    const result = await service.getBackground(
      backgroundId,
      c.executionCtx?.waitUntil?.bind(c.executionCtx)
    );

    if (!result.success || !result.imageId) {
      console.warn("[Background] Failed to get image:", result.error);
      const imageId = backgroundId || crypto.randomUUID().slice(0, 8);
      return returnMockImage(imageId);
    }

    // Note: Background preload is no longer needed as queue is filled synchronously
    // in getBackground() method when queue is not full

    // Return 302 redirect to same-origin image endpoint
    // This allows frontend to read Image-Id header (cross-origin redirects block headers)
    // The /image/:id endpoint returns the image from R2 with proper headers
    const sameOriginUrl = `/api/background/image/${result.imageId}`;
    console.log(`[Background] Redirecting to same-origin: ${sameOriginUrl}`);

    // For refresh requests (user clicking "Change Background"), disable caching
    // to ensure browser always fetches a new random image
    // For normal requests (initial load), allow caching for performance
    const cacheControl = isRefreshRequest
      ? "no-cache, no-store, must-revalidate"
      : "public, max-age=3600, stale-while-revalidate=1800";

    return new Response(null, {
      status: 302,
      headers: {
        Location: sameOriginUrl,
        "Cache-Control": cacheControl,
      },
    });
  } catch (error) {
    console.error("[Background] Error:", error);
    const imageId = backgroundId || crypto.randomUUID().slice(0, 8);
    return returnMockImage(imageId, 60);
  }
});

/**
 * GET /api/background/image/:id
 *
 * Get image directly from R2 (for same-origin access)
 */
background.get("/image/:id", async (c) => {
  const { id } = c.req.param();

  if (!c.env.R2) {
    return returnMockImage(id);
  }

  try {
    const r2Key = `images/${id}`;
    const object = await c.env.R2.get(r2Key);

    if (!object) {
      return returnMockImage(id);
    }

    return new Response(object.body, {
      headers: {
        "Content-Type": object.httpMetadata?.contentType || "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Image-Id": id,
      },
    });
  } catch (error) {
    console.error(`[Background] Error getting image ${id}:`, error);
    return returnMockImage(id);
  }
});

/**
 * GET /api/background/proxy
 *
 * Proxy for R2 images (development fallback)
 */
background.get("/proxy", async (c) => {
  const imageId = c.req.query("imageId");
  const r2Url = c.req.query("r2Url");

  if (!imageId || !r2Url) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "Missing imageId or r2Url");
  }

  try {
    const response = await fetch(decodeURIComponent(r2Url));
    if (!response.ok) {
      return returnMockImage(imageId);
    }

    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get("content-type") || "image/jpeg";

    return new Response(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
        "Image-Id": imageId,
      },
    });
  } catch (error) {
    console.error("[Background] Proxy error:", error);
    return returnMockImage(imageId);
  }
});

/**
 * GET /api/background/presets
 *
 * Get preset background options
 */
background.get("/presets", async (c) => {
  return c.json({
    presets: [
      { id: "gradient-1", name: "Ocean Blue" },
      { id: "gradient-2", name: "Sunset Orange" },
      { id: "gradient-3", name: "Forest Green" },
      { id: "gradient-4", name: "Royal Purple" },
    ],
  });
});

// =============================================================================
// Admin Routes (requires auth token)
// =============================================================================

/**
 * POST /api/background/admin
 *
 * Admin operations for background service
 * Requires REFRESH_CACHE_TOKEN for authorization
 */
background.post("/admin", async (c) => {
  try {
    const body = await c.req.json();
    const { action, refreshToken } = body as {
      action: string;
      refreshToken?: string;
    };

    // Verify token for protected actions
    const expectedToken = c.env.REFRESH_CACHE_TOKEN;
    const isAuthorized = !expectedToken || refreshToken === expectedToken;

    // Health check (no auth required)
    if (action === "health_check" || action === "stats") {
      const kvClient = createKVClient(c.env.KV);
      const r2Client = createR2Client(c.env.R2, {
        publicUrl: c.env.R2_PUBLIC_URL,
      });

      const service = createBackgroundService({
        kv: kvClient,
        r2: r2Client,
        apiKeys: {
          pexels: c.env.PEXELS_API_KEY,
          pixabay: c.env.PIXABAY_API_KEY,
          unsplash: c.env.UNSPLASH_ACCESS_KEY,
        },
      });

      const stats = await service.getStats();
      const r2Stats = await r2Client.getStorageStats();

      return c.json({
        success: true,
        stats: {
          queue: stats,
          r2: r2Stats,
          apiKeysConfigured: {
            pexels: !!c.env.PEXELS_API_KEY,
            pixabay: !!c.env.PIXABAY_API_KEY,
            unsplash: !!c.env.UNSPLASH_ACCESS_KEY,
          },
        },
        timestamp: Date.now(),
      });
    }

    // Protected actions require authorization
    if (!isAuthorized) {
      return c.json({ success: false, error: "Unauthorized" }, 401);
    }

    // Cleanup action
    if (action === "cleanup") {
      const kvClient = createKVClient(c.env.KV);
      const r2Client = createR2Client(c.env.R2, {
        publicUrl: c.env.R2_PUBLIC_URL,
      });

      // 1. 获取过期图片列表
      const queue = await kvClient.get<ImageCacheQueue>("background_image_queue");
      const now = Date.now();
      const expiredImageIds = queue?.images
        .filter((img) => img.expiry <= now)
        .map((img) => img.id) ?? [];

      // 2. 批量查询过期图片对应的活跃 share link
      let protectedImageIds: string[] = [];
      if (expiredImageIds.length > 0) {
        const db = drizzle(c.env.DB);

        const activeShareLinks = await db
          .selectDistinct({
            backgroundImageId: shareLinks.backgroundId,
          })
          .from(shareLinks)
          .where(
            and(
              inArray(shareLinks.backgroundId, expiredImageIds),
              gt(shareLinks.expiresAt, now),
              eq(shareLinks.isActive, true),
              isNotNull(shareLinks.backgroundId)
            )
          );

        protectedImageIds = activeShareLinks
          .map((link: { backgroundImageId: string | null }) => link.backgroundImageId)
          .filter((id: string | null): id is string => id !== null);
      }

      // 3. 调用 cleanup，传入保护的图片 ID
      const service = createBackgroundService({
        kv: kvClient,
        r2: r2Client,
        apiKeys: {
          pexels: c.env.PEXELS_API_KEY,
          pixabay: c.env.PIXABAY_API_KEY,
          unsplash: c.env.UNSPLASH_ACCESS_KEY,
        },
      });

      const result = await service.cleanup(protectedImageIds);

      return c.json({
        success: true,
        message: "Cleanup completed",
        result,
      });
    }

    return c.json({ success: false, error: "Unknown action" }, 400);
  } catch (error) {
    console.error("[Background] Admin error:", error);
    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// =============================================================================
// Protected User Routes
// =============================================================================

background.use("/upload/*", authMiddleware);
background.use("/delete/*", authMiddleware);

background.get("/list", authMiddleware, async (c) => {
  return c.json({
    success: true,
    backgrounds: [],
    message: "Background list - Use presets or default backgrounds",
  });
});

background.post("/upload", authMiddleware, async (c) => {
  try {
    const formData = await c.req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "No file provided");
    }

    return c.json({
      success: false,
      message: "Background upload - Coming soon",
    });
  } catch (error) {
    return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, "Upload failed");
  }
});

background.delete("/:id", authMiddleware, async (c) => {
  return c.json({ success: true, message: "Delete - Coming soon" });
});

export { background };
