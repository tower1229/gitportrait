import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import { extractR2Key } from "@/shared/utils/image-url";
import { timingSafeTokenEqual } from "@/services/wallpapers/r2-wallpapers";
import { extractBearerToken } from "../middleware/auth";
import { aiPortraits } from "../../services/db/schema";
import { errorResponse, HttpStatus, handleError } from "../utils/response";

// Generation and eligibility live under /api/profile/:username/portrait.
const portrait = new Hono<{ Bindings: Bindings }>();

/**
 * GET /api/ai/portrait/view/:id
 *
 * View portrait image (proxy to avoid CORS issues)
 * - id: Portrait ID
 * - Returns image data for display in browser
 * - Public access (no authentication required) for sharing
 */
portrait.get("/view/:id", async (c) => {
  try {
    const portraitId = c.req.param("id");

    const db = drizzle(c.env.DB);

    // Get portrait (no ownership verification - public access for sharing)
    const portrait = await db
      .select({
        imageUrl: aiPortraits.imageUrl,
      })
      .from(aiPortraits)
      .where(eq(aiPortraits.id, portraitId))
      .get();

    if (!portrait) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Portrait not found");
    }

    if (!portrait.imageUrl) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Portrait image not found");
    }

    // Extract R2 key from imageUrl
    // Supports both formats:
    // - Full URL: https://pub-xxx.r2.dev/ai-portraits/...
    // - R2 key: ai-portraits/user123/2025/12/portrait.png
    const r2Key = extractR2Key(portrait.imageUrl);
    if (!r2Key) {
      console.error(
        "[Portrait API] Invalid imageUrl format:",
        portrait.imageUrl
      );
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Invalid image URL format"
      );
    }

    // Get image directly from R2 bucket
    if (!c.env.R2) {
      return errorResponse(
        c,
        HttpStatus.SERVICE_UNAVAILABLE,
        "R2 bucket not configured"
      );
    }

    const object = await c.env.R2.get(r2Key);
    if (!object) {
      console.error(`[Portrait API] R2 object not found: ${r2Key}`);
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        "Image not found in storage"
      );
    }

    const contentType = object.httpMetadata?.contentType || "image/png";

    // Return image for viewing (no download header)
    return new Response(object.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error("[Portrait API] view error:", error);
    return handleError(c, error, "Failed to view portrait");
  }
});

/**
 * POST /api/ai/portrait/admin
 *
 * Admin operations for portrait image cleanup
 * Requires REFRESH_CACHE_TOKEN for authorization (same as background admin)
 *
 * Actions:
 * - cleanup: Clean up orphaned R2 image files
 * - stats: Get cleanup statistics (no auth required)
 */
portrait.post("/admin", async (c) => {
  try {
    const body = await c.req.json();
    const { action, refreshToken, cursor, maxScanPerRun, batchDeleteSize } =
      body as {
        action: string;
        refreshToken?: string;
        cursor?: string;
        maxScanPerRun?: number;
        batchDeleteSize?: number;
      };

    // Stats action (no auth required)
    if (action === "stats" || action === "health_check") {
      // Return basic stats about cleanup capability
      return c.json({
        success: true,
        stats: {
          r2Available: !!c.env.R2,
          cleanupEnabled: true,
          defaultConfig: {
            maxScanPerRun: 500,
            batchDeleteSize: 100,
          },
        },
        timestamp: Date.now(),
      });
    }

    // Protected actions require REFRESH_CACHE_TOKEN to be configured (fail-closed)
    const expectedToken = c.env.REFRESH_CACHE_TOKEN;
    if (!expectedToken) {
      return c.json(
        { success: false, error: "未配置 REFRESH_CACHE_TOKEN" },
        503
      );
    }

    const bearerToken = extractBearerToken(c.req.header("authorization"));
    const bodyToken =
      typeof refreshToken === "string" ? refreshToken.trim() : "";
    const providedToken = bearerToken || bodyToken;

    if (
      !providedToken ||
      !(await timingSafeTokenEqual(providedToken, expectedToken))
    ) {
      return c.json({ success: false, error: "Unauthorized" }, 401);
    }

    // Cleanup action
    if (action === "cleanup") {
      if (!c.env.R2) {
        return c.json(
          { success: false, error: "R2 bucket not available" },
          503
        );
      }

      const { cleanupOrphanedPortraitImages } = await import(
        "../../services/portrait/portrait-image-cleanup"
      );

      const result = await cleanupOrphanedPortraitImages(
        c.env.DB,
        c.env.R2,
        cursor,
        {
          maxScanPerRun,
          batchDeleteSize,
          verbose: true,
        }
      );

      return c.json({
        success: true,
        message: "Cleanup completed",
        result,
      });
    }

    return c.json({ success: false, error: "Unknown action" }, 400);
  } catch (error) {
    console.error("[Portrait API] Admin error:", error);
    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

export { portrait };
