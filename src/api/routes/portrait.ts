import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import { normalizeFaceRegions } from "@/shared/portrait-faces";
import {
  extractR2Key,
  normalizeSafeImageMimeType,
} from "@/shared/utils/image-url";
import { adminBearerAuthMiddleware, resolveOptionalSessionUser } from "../middleware/auth";
import { aiPortraits } from "../../services/db/schema";
import { claimPortraitFaceRetry, savePortraitFaceRegions } from "../../services/portrait/portrait-face-regions";
import { logError } from "../utils/logger";
import { errorResponse, HttpStatus, handleError } from "../utils/response";
import {
  parseJsonObject,
  parseOptionalPositiveInt,
  parseOptionalString,
  ValidationError,
} from "../utils/validation";

// Generation and eligibility live under /api/profile/:username/portrait.
const portrait = new Hono<{ Bindings: Bindings }>();

const faceBodyLimit = bodyLimit({
  maxSize: 2048,
  onError: (c) => errorResponse(c, 413, "剧照定位数据过大。"),
});

async function handleFaceRequest(c: Context<{ Bindings: Bindings }>, action: "retry" | "save") {
  const id = c.req.param("id");
  if (!id || !/^[\w-]{1,128}$/.test(id) ||
      !/^application\/json(?:\s*;|$)/i.test(c.req.header("Content-Type") ?? "")) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "剧照定位请求无效。");
  }
  try {
    const user = await resolveOptionalSessionUser(c.env, c.req.raw.headers);
    if (!user) return errorResponse(c, HttpStatus.UNAUTHORIZED, "请先登录。");
    const body = await parseJsonObject(c);
    if (action === "retry") {
      if (Object.keys(body).length) return errorResponse(c, HttpStatus.BAD_REQUEST, "补检请求无效。");
      const result = await claimPortraitFaceRetry(c.env.DB, user.id, id);
      if (!result) return errorResponse(c, HttpStatus.NOT_FOUND, "未找到剧照。");
      return c.json(result);
    }
    const regions = normalizeFaceRegions(body.faceRegions);
    if (!regions || Object.keys(body).length !== 1) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "剧照定位数据无效。");
    }
    const faceRegions = await savePortraitFaceRegions(c.env.DB, user.id, id, regions);
    if (!faceRegions) return errorResponse(c, HttpStatus.NOT_FOUND, "未找到剧照。");
    return c.json({ faceRegions });
  } catch (error) {
    if (error instanceof ValidationError) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, error.message);
    }
    return handleError(c, error, action === "retry" ? "申请剧照补检失败。" : "保存剧照定位数据失败。");
  }
}

portrait.post("/:id/face-regions/retry", faceBodyLimit, c => handleFaceRequest(c, "retry"));
portrait.put("/:id/face-regions", faceBodyLimit, c => handleFaceRequest(c, "save"));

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
      logError("portrait.view.invalid_image_url", {
        portraitId,
        imageUrl: portrait.imageUrl,
      });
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
      logError("portrait.view.r2_not_found", { portraitId, r2Key });
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        "Image not found in storage"
      );
    }

    const rawContentType = object.httpMetadata?.contentType;
    const contentType = rawContentType
      ? normalizeSafeImageMimeType(rawContentType)
      : "image/png";
    if (!contentType) {
      logError("portrait.view.unsupported_content_type", {
        portraitId,
        r2Key,
        contentType: rawContentType,
      });
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Unsupported portrait media type"
      );
    }

    // Return image for viewing (no download header)
    return new Response(object.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to view portrait");
  }
});

/**
 * POST /api/ai/portrait/admin
 *
 * Admin operations for portrait image cleanup.
 * All actions require Bearer REFRESH_CACHE_TOKEN authorization.
 *
 * Actions:
 * - cleanup: Clean up orphaned R2 image files
 * - stats / health_check: Get cleanup capability statistics
 */
portrait.post("/admin", adminBearerAuthMiddleware, async (c) => {
  try {
    const body = await parseJsonObject(c);
    const action = parseOptionalString(body, "action", { maxLength: 64 });
    const cursor = parseOptionalString(body, "cursor", { maxLength: 1024 });
    const maxScanPerRun = parseOptionalPositiveInt(body, "maxScanPerRun");
    const batchDeleteSize = parseOptionalPositiveInt(body, "batchDeleteSize");

    if (!action) {
      return c.json({ success: false, error: "Missing action" }, 400);
    }

    if (action === "stats" || action === "health_check") {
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
    if (error instanceof ValidationError) {
      return c.json({ success: false, error: error.message }, 400);
    }
    logError("portrait.admin.error", {
      requestId: typeof c.get === "function" ? c.get("requestId") : undefined,
      error,
    });
    return c.json(
      {
        success: false,
        error: "Portrait admin operation failed",
      },
      500
    );
  }
});

export { portrait };
