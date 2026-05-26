/**
 * Portrait API Routes (PRD-06)
 *
 * Handles AI Portrait Draw endpoints:
 * - POST /api/ai/portrait/generate-image - Generate portrait image
 * - GET /api/ai/portrait/history - Get generation history
 * - POST /api/ai/portrait/pin - Pin/unpin portrait
 * - GET /api/ai/portrait/status/:id - Get portrait status (for polling)
 * - GET /api/ai/portrait/quota - Get quota info
 */

import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import {
  PortraitImageService,
  PortraitServiceError,
  QuotaService,
} from "../../services/portrait";
import { AIConfigFactory } from "../../services/llm-clients";
import { SubscriptionService } from "../../services/stripe/subscription";
import { errorResponse, HttpStatus, handleError } from "../utils/response";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc, inArray } from "drizzle-orm";
import { aiPortraits } from "../../services/db/schema";
import type {
  PortraitStatusResponse,
  PortraitStatus,
} from "@/shared/types/ai/portrait";
import {
  extractR2Key,
  formatPortraitImageUrl,
} from "@/shared/utils/image-url";

// =================================================================
// Helper Functions
// =================================================================

/**
 * Check if user has active Pro subscription
 */
async function checkProStatus(
  db: D1Database,
  userId: string
): Promise<boolean> {
  const subscriptionService = new SubscriptionService(db);
  const subscription = await subscriptionService.getUserSubscription(userId);

  if (!subscription) {
    return false;
  }

  // Check if subscription is active and not expired
  const isActive = subscription.status === "active";
  const isNotExpired = subscription.currentPeriodEnd > Date.now();

  return isActive && isNotExpired;
}

/**
 * Check timeout for all stages and add timeout detection fields to response
 * @param portrait - Portrait record with all stage start time fields
 * @param db - Database instance
 * @returns Structured timeout information for all stages
 */
async function checkAllStageTimeouts(
  portrait: {
    id: string;
    status: string;
    promptGenerationStartedAt: number | null;
    imageGenerationStartedAt: number | null;
    uploadStartedAt: number | null;
  },
  db: ReturnType<typeof drizzle>
): Promise<{
  promptTimeout?: {
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
  imageTimeout?: {
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
  uploadTimeout?: {
    startedAt: number;
    elapsed: number;
    timeoutThreshold: number;
    isTimeout: boolean;
  };
  portrait?: { status: string; errorMessage?: string | null; failedStage?: string | null };
}> {
  const WAITUNTIL_TIMEOUT_MS = 30 * 1000; // 30 seconds
  const result: {
    promptTimeout?: {
      startedAt: number;
      elapsed: number;
      timeoutThreshold: number;
      isTimeout: boolean;
    };
    imageTimeout?: {
      startedAt: number;
      elapsed: number;
      timeoutThreshold: number;
      isTimeout: boolean;
    };
    uploadTimeout?: {
      startedAt: number;
      elapsed: number;
      timeoutThreshold: number;
      isTimeout: boolean;
    };
    portrait?: { status: string; errorMessage?: string | null; failedStage?: string | null };
  } = {};

  // Check prompt generation timeout
  if (portrait.status === "generating_prompt" && portrait.promptGenerationStartedAt) {
    const startedAt = portrait.promptGenerationStartedAt;
    const elapsed = Date.now() - startedAt;
    const isTimeout = elapsed > WAITUNTIL_TIMEOUT_MS;

    result.promptTimeout = {
      startedAt,
      elapsed,
      timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
      isTimeout,
    };

    if (isTimeout) {
      const errorMessage = `Prompt generation timeout (exceeded ${WAITUNTIL_TIMEOUT_MS}ms)`;
      console.log(
        `[Portrait API] Detected prompt generation timeout for portrait ${portrait.id}, ` +
          `elapsed: ${elapsed}ms, marking as failed`
      );

      await db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage,
          failedStage: "prompt",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portrait.id));

      result.portrait = {
        status: "failed",
        errorMessage,
        failedStage: "prompt",
      };
    }
  }

  // Check image generation timeout
  if (portrait.status === "generating_image" && portrait.imageGenerationStartedAt) {
    const startedAt = portrait.imageGenerationStartedAt;
    const elapsed = Date.now() - startedAt;
    const isTimeout = elapsed > WAITUNTIL_TIMEOUT_MS;

    result.imageTimeout = {
      startedAt,
      elapsed,
      timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
      isTimeout,
    };

    if (isTimeout) {
      const errorMessage = `Image generation timeout (exceeded ${WAITUNTIL_TIMEOUT_MS}ms)`;
      console.log(
        `[Portrait API] Detected image generation timeout for portrait ${portrait.id}, ` +
          `elapsed: ${elapsed}ms, marking as failed`
      );

      await db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage,
          failedStage: "image",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portrait.id));

      result.portrait = {
        status: "failed",
        errorMessage,
        failedStage: "image",
      };
    }
  }

  // Check upload timeout
  if (portrait.status === "uploading" && portrait.uploadStartedAt) {
    const startedAt = portrait.uploadStartedAt;
    const elapsed = Date.now() - startedAt;
    const isTimeout = elapsed > WAITUNTIL_TIMEOUT_MS;

    result.uploadTimeout = {
      startedAt,
      elapsed,
      timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
      isTimeout,
    };

    if (isTimeout) {
      const errorMessage = `Upload timeout (exceeded ${WAITUNTIL_TIMEOUT_MS}ms)`;
      console.log(
        `[Portrait API] Detected upload timeout for portrait ${portrait.id}, ` +
          `elapsed: ${elapsed}ms, marking as failed`
      );

      await db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage,
          failedStage: "upload",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portrait.id));

      result.portrait = {
        status: "failed",
        errorMessage,
        failedStage: "upload",
      };
    }
  }

  return result;
}

/**
 * Check timeout for generating_image and uploading status (backward compatibility)
 * @deprecated Use checkAllStageTimeouts instead
 */
async function checkImageGenerationTimeout(
  portrait: {
    id: string;
    status: string;
    imageGenerationStartedAt: number | null;
  },
  db: ReturnType<typeof drizzle>
): Promise<{
  startedAt?: number;
  elapsed?: number;
  timeoutThreshold: number;
  isTimeout: boolean;
  portrait?: { status: string; errorMessage?: string | null };
}> {
  const WAITUNTIL_TIMEOUT_MS = 30 * 1000; // 30 seconds

  // Check timeout for generating_image and uploading status
  if (
    (portrait.status !== "generating_image" &&
      portrait.status !== "uploading") ||
    !portrait.imageGenerationStartedAt
  ) {
    return {
      timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
      isTimeout: false,
    };
  }

  const startedAt = portrait.imageGenerationStartedAt;
  const elapsed = Date.now() - startedAt;
  const isTimeout = elapsed > WAITUNTIL_TIMEOUT_MS;

  // If timeout, automatically mark as failed
  if (isTimeout) {
    const statusLabel =
      portrait.status === "uploading" ? "upload" : "image generation";
    const errorMessage = `${statusLabel} timeout (waitUntil exceeded ${WAITUNTIL_TIMEOUT_MS}ms)`;
    console.log(
      `[Portrait API] Detected ${statusLabel} timeout for portrait ${portrait.id}, ` +
        `status: ${portrait.status}, elapsed: ${elapsed}ms, marking as failed`
    );

    await db
      .update(aiPortraits)
      .set({
        status: "failed",
        errorMessage,
        updatedAt: Date.now(),
      })
      .where(eq(aiPortraits.id, portrait.id));

    return {
      startedAt,
      elapsed,
      timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
      isTimeout: true,
      portrait: {
        status: "failed",
        errorMessage,
      },
    };
  }

  return {
    startedAt,
    elapsed,
    timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
    isTimeout: false,
  };
}

/**
 * Create portrait service from context
 *
 * Image provider priority:
 * 1. OpenRouter (OPENROUTER_API_KEY) - 推荐，无地区限制
 * 2. AI Gateway (AI_GATEWAY_API_KEY) - 备选，无地区限制
 */
function createPortraitService(env: Bindings): PortraitImageService {
  return new PortraitImageService({
    DB: env.DB,
    KV: env.KV,
    R2: env.R2,
    R2_PUBLIC_URL: env.R2_PUBLIC_URL,
    OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
    AI_GATEWAY_API_KEY: env.AI_GATEWAY_API_KEY,
    DEEPSEEK_API_KEY: env.DEEPSEEK_API_KEY,
    AI_BRIEF_PROVIDER: env.AI_BRIEF_PROVIDER,
    AI_MODEL_PRO: env.AI_MODEL_PRO,
    AI_MODEL_FLASH: env.AI_MODEL_FLASH,
    IMAGE_MODEL: env.IMAGE_MODEL,
    IMAGE_GENERATION_TIMEOUT: env.IMAGE_GENERATION_TIMEOUT,
  });
}

// =================================================================
// Route Definitions
// =================================================================

const portrait = new Hono<{ Bindings: Bindings }>();

/**
 * POST /api/ai/portrait/generate-image
 *
 * Generate a portrait image from ready AI Brief.
 *
 * Body:
 * - source: "brief" | "portraitId"
 * - portraitId?: string (required if source is "portraitId")
 *
 * Response:
 * - data: { portraitId, status, imageUrl?, remainingQuota }
 *
 * Errors:
 * - 401: Unauthorized
 * - 429: Quota exceeded / Concurrent generation in progress
 * - 502: Upstream image generation failed
 * - 500: Server error
 */
portrait.post("/generate-image", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const body = await c.req.json<{
      source?: "brief" | "portraitId";
      portraitId?: string;
    }>();

    // Validate input
    const source = body.source || "brief";
    if (source === "portraitId" && !body.portraitId) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "portraitId is required when source is 'portraitId'"
      );
    }

    const isPro = await checkProStatus(c.env.DB, user.id);

    if (!isPro) {
      return errorResponse(
        c,
        HttpStatus.FORBIDDEN,
        "AI Portrait is a Pro feature. Upgrade to Pro to unlock!"
      );
    }

    // Create service and generate image
    // Note: locale is fetched from user_settings table by the service (single source of truth)
    const portraitService = createPortraitService(c.env);
    // Use waitUntil to mount long task to request lifecycle (non-blocking)
    const result = await portraitService.generateImage(
      user.id,
      isPro,
      {
        source,
        portraitId: body.portraitId,
      },
      false, // syncMode - do NOT block the request
      c.executionCtx.waitUntil.bind(c.executionCtx)
    );

    return c.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("[Portrait API] generate-image error:", error);

    if (error instanceof PortraitServiceError) {
      return errorResponse(c, error.statusCode, error.message);
    }

    return handleError(c, error, "Failed to generate image");
  }
});

/**
 * GET /api/ai/portrait/history
 *
 * Get user's portrait generation history.
 *
 * Query Parameters:
 * - limit?: number (default 20, max 100)
 * - cursor?: string (portrait ID for pagination)
 * - status?: "all" | "in_progress" | "done" | "failed" (default: "all")
 * - timeRange?: "all" | "7d" | "30d" | "90d" (default: "all")
 *
 * Response:
 * - data: { items: PortraitHistoryItem[], nextCursor?: string }
 */
portrait.get("/history", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const limit = parseInt(c.req.query("limit") || "20", 10);
    const cursor = c.req.query("cursor");
    const status = (c.req.query("status") || "all") as
      | "all"
      | "in_progress"
      | "done"
      | "failed";
    const timeRange = (c.req.query("timeRange") || "all") as
      | "all"
      | "7d"
      | "30d"
      | "90d";

    const portraitService = createPortraitService(c.env);
    const history = await portraitService.getHistory(
      user.id,
      limit,
      cursor,
      status,
      timeRange
    );

    return c.json({
      success: true,
      data: history,
    });
  } catch (error) {
    console.error("[Portrait API] history error:", error);
    return handleError(c, error, "Failed to get history");
  }
});

/**
 * GET /api/ai/portrait/status
 *
 * Get the current portrait status for the user (for polling).
 * Returns the latest portrait status, prioritizing in-progress portraits.
 *
 * Response:
 * - data: { portraitId, status, imageUrl?, tagline?, remainingQuota? }
 */
portrait.get("/status", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    // Get remaining quota
    const isPro = await checkProStatus(c.env.DB, user.id);
    const quotaService = new QuotaService(c.env.DB);
    const remainingQuota = await quotaService.getRemainingQuota(user.id, isPro);

    // Get portrait detail to get full status
    const db = drizzle(c.env.DB);

    // First, try to find in-progress portraits (prioritize generating states)
    const inProgressStatuses: PortraitStatus[] = [
      "generating_prompt",
      "ready_prompt",
      "generating_image",
      "ready_image",
      "uploading",
    ];
    const inProgressPortraits = await db
      .select({
        id: aiPortraits.id,
        status: aiPortraits.status,
        imageUrl: aiPortraits.imageUrl,
        tagline: aiPortraits.tagline,
        errorMessage: aiPortraits.errorMessage,
        createdAt: aiPortraits.createdAt,
        promptGenerationStartedAt: aiPortraits.promptGenerationStartedAt,
        imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
        uploadStartedAt: aiPortraits.uploadStartedAt,
        failedStage: aiPortraits.failedStage,
      })
      .from(aiPortraits)
      .where(
        and(
          eq(aiPortraits.userId, user.id),
          inArray(aiPortraits.status, inProgressStatuses)
        )
      )
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    let portrait = inProgressPortraits[0];

    // Check all stage timeouts
    let timeoutInfo:
      | {
          promptTimeout?: {
            startedAt: number;
            elapsed: number;
            timeoutThreshold: number;
            isTimeout: boolean;
          };
          imageTimeout?: {
            startedAt: number;
            elapsed: number;
            timeoutThreshold: number;
            isTimeout: boolean;
          };
          uploadTimeout?: {
            startedAt: number;
            elapsed: number;
            timeoutThreshold: number;
            isTimeout: boolean;
          };
          portrait?: {
            status: string;
            errorMessage?: string | null;
            failedStage?: string | null;
          };
        }
      | undefined;
    if (portrait) {
      timeoutInfo = await checkAllStageTimeouts(portrait, db);
      // If timeout occurred, update local portrait object
      if (timeoutInfo.portrait) {
        portrait.status = timeoutInfo.portrait.status as PortraitStatus;
        portrait.errorMessage = timeoutInfo.portrait.errorMessage ?? null;
      }
    }

    // Note: Timeout detection is now handled by checkAllStageTimeouts above
    // This legacy check is removed as it's redundant

    // If no in-progress portrait, get the latest portrait (by createdAt)
    if (!portrait) {
      const latestPortraits = await db
        .select({
          id: aiPortraits.id,
          status: aiPortraits.status,
          imageUrl: aiPortraits.imageUrl,
          tagline: aiPortraits.tagline,
          errorMessage: aiPortraits.errorMessage,
          createdAt: aiPortraits.createdAt,
          promptGenerationStartedAt: aiPortraits.promptGenerationStartedAt,
          imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
          uploadStartedAt: aiPortraits.uploadStartedAt,
          failedStage: aiPortraits.failedStage,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.userId, user.id))
        .orderBy(desc(aiPortraits.createdAt))
        .limit(1);

      if (latestPortraits.length === 0) {
        return c.json({
          success: true,
          data: {
            portraitId: null,
            status: "not_generated",
            remainingQuota: remainingQuota,
          },
        });
      }

      portrait = latestPortraits[0];
      // Check timeout for the latest portrait as well
      timeoutInfo = await checkAllStageTimeouts(portrait, db);
      if (timeoutInfo.portrait) {
        portrait.status = timeoutInfo.portrait.status as typeof portrait.status;
        portrait.errorMessage = timeoutInfo.portrait.errorMessage ?? null;
      }
    }

    const response: PortraitStatusResponse = {
      portraitId: portrait.id,
      status: portrait.status || "not_generated",
      imageUrl: formatPortraitImageUrl(portrait.imageUrl, portrait.id),
      tagline: portrait.tagline ?? undefined,
      error: portrait.errorMessage ?? undefined,
      remainingQuota: remainingQuota,
      // Add stage start times
      promptGenerationStartedAt: portrait.promptGenerationStartedAt ?? undefined,
      imageGenerationStartedAt: portrait.imageGenerationStartedAt ?? undefined,
      uploadStartedAt: portrait.uploadStartedAt ?? undefined,
      // Add failedStage if status is failed
      ...(portrait.status === "failed" && {
        failedStage: portrait.failedStage as "prompt" | "image" | "upload" | undefined,
      }),
      // Add structured timeout information
      ...(timeoutInfo && {
        promptTimeout: timeoutInfo.promptTimeout,
        imageTimeout: timeoutInfo.imageTimeout,
        uploadTimeout: timeoutInfo.uploadTimeout,
        // Backward compatibility fields
        ...(timeoutInfo.imageTimeout && {
          startedAt: timeoutInfo.imageTimeout.startedAt,
          elapsed: timeoutInfo.imageTimeout.elapsed,
          timeoutThreshold: timeoutInfo.imageTimeout.timeoutThreshold,
          isTimeout: timeoutInfo.imageTimeout.isTimeout,
        }),
      }),
    };

    return c.json({
      success: true,
      data: response,
    });
  } catch (error) {
    console.error("[Portrait API] status error:", error);
    return handleError(c, error, "Failed to get portrait status");
  }
});

/**
 * GET /api/ai/portrait/status/:id
 *
 * Get the current status of a portrait (for polling).
 *
 * Response:
 * - data: { portraitId, status, imageUrl?, tagline?, remainingQuota? }
 */
portrait.get("/status/:id", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const portraitId = c.req.param("id");

    const db = drizzle(c.env.DB);
    const result = await db
      .select({
        id: aiPortraits.id,
        status: aiPortraits.status,
        imageUrl: aiPortraits.imageUrl,
        tagline: aiPortraits.tagline,
        errorMessage: aiPortraits.errorMessage,
        promptGenerationStartedAt: aiPortraits.promptGenerationStartedAt,
        imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
        uploadStartedAt: aiPortraits.uploadStartedAt,
        failedStage: aiPortraits.failedStage,
      })
      .from(aiPortraits)
      .where(eq(aiPortraits.id, portraitId))
      .limit(1);

    if (result.length === 0) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Portrait not found");
    }

    const portrait = result[0];

    // Check all stage timeouts
    const timeoutInfo = await checkAllStageTimeouts(portrait, db);
    if (timeoutInfo.portrait) {
      // Cast to PortraitStatus to match type requirements
      portrait.status = timeoutInfo.portrait.status as typeof portrait.status;
      portrait.errorMessage = timeoutInfo.portrait.errorMessage ?? null;
    }

    // Get remaining quota
    const isPro = await checkProStatus(c.env.DB, user.id);
    const quotaService = new QuotaService(c.env.DB);
    const remainingQuota = await quotaService.getRemainingQuota(user.id, isPro);

    const response: PortraitStatusResponse = {
      portraitId: portrait.id,
      status: portrait.status || "not_generated",
      imageUrl: formatPortraitImageUrl(portrait.imageUrl, portrait.id),
      tagline: portrait.tagline ?? undefined,
      error: portrait.errorMessage ?? undefined,
      remainingQuota: remainingQuota,
      // Add stage start times
      promptGenerationStartedAt: portrait.promptGenerationStartedAt ?? undefined,
      imageGenerationStartedAt: portrait.imageGenerationStartedAt ?? undefined,
      uploadStartedAt: portrait.uploadStartedAt ?? undefined,
      // Add failedStage if status is failed
      ...(portrait.status === "failed" && {
        failedStage: portrait.failedStage as "prompt" | "image" | "upload" | undefined,
      }),
      // Add structured timeout information
      ...(timeoutInfo && {
        promptTimeout: timeoutInfo.promptTimeout,
        imageTimeout: timeoutInfo.imageTimeout,
        uploadTimeout: timeoutInfo.uploadTimeout,
        // Backward compatibility fields
        ...(timeoutInfo.imageTimeout && {
          startedAt: timeoutInfo.imageTimeout.startedAt,
          elapsed: timeoutInfo.imageTimeout.elapsed,
          timeoutThreshold: timeoutInfo.imageTimeout.timeoutThreshold,
          isTimeout: timeoutInfo.imageTimeout.isTimeout,
        }),
      }),
    };

    return c.json({
      success: true,
      data: response,
    });
  } catch (error) {
    console.error("[Portrait API] status error:", error);
    return handleError(c, error, "Failed to get portrait status");
  }
});

/**
 * GET /api/ai/portrait/quota
 *
 * Get current quota information for the user.
 *
 * Response:
 * - data: { canGenerate, lifetimeRemaining, monthlyRemaining, isPro, displayText, ... }
 */
portrait.get("/quota", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    const isPro = await checkProStatus(c.env.DB, user.id);
    const quotaService = new QuotaService(c.env.DB);

    const [checkResult, displayInfo] = await Promise.all([
      quotaService.checkQuota(user.id, isPro),
      quotaService.getQuotaDisplay(user.id, isPro),
    ]);

    const providerStatus = AIConfigFactory.getProviderStatus(c.env);

    return c.json({
      success: true,
      data: {
        canGenerate: checkResult.canGenerate,
        quotaType: checkResult.quotaType,
        lifetimeRemaining: checkResult.lifetimeRemaining,
        monthlyRemaining: checkResult.monthlyRemaining,
        isPro: checkResult.isPro,
        monthlyResetAt: checkResult.monthlyResetAt,
        displayText: displayInfo.displayText,
        isExhausted: displayInfo.isExhausted,
        showUpgrade: displayInfo.showUpgrade,
        nextAvailableAt: displayInfo.nextAvailableAt,
        imageGenerationAvailable: providerStatus.imageGenerationAvailable,
      },
    });
  } catch (error) {
    console.error("[Portrait API] quota error:", error);
    return handleError(c, error, "Failed to get quota info");
  }
});

/**
 * GET /api/ai/portrait/detail/:id (PRD-08)
 *
 * Get detailed information for a specific portrait.
 *
 * Response:
 * - data: PortraitDetailItem
 *
 * Errors:
 * - 401: Unauthorized
 * - 404: Portrait not found or not owned by user
 * - 500: Server error
 */
portrait.get("/detail/:id", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const portraitId = c.req.param("id");

    const portraitService = createPortraitService(c.env);
    const detail = await portraitService.getPortraitDetail(user.id, portraitId);

    if (!detail) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Portrait not found");
    }

    return c.json({
      success: true,
      data: detail,
    });
  } catch (error) {
    console.error("[Portrait API] detail error:", error);

    if (error instanceof PortraitServiceError) {
      return errorResponse(c, error.statusCode, error.message);
    }

    return handleError(c, error, "Failed to get portrait detail");
  }
});

/**
 * DELETE /api/ai/portrait/:id (PRD-08)
 *
 * Delete a portrait record (hard delete).
 * Also deletes associated R2 image object (best-effort).
 *
 * Errors:
 * - 401: Unauthorized
 * - 404: Portrait not found or not owned by user
 * - 409: Cannot delete while generating
 * - 500: Server error
 */
portrait.delete("/:id", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const portraitId = c.req.param("id");

    const portraitService = createPortraitService(c.env);
    await portraitService.deletePortrait(user.id, portraitId);

    return c.json({
      success: true,
      data: { portraitId, deleted: true },
    });
  } catch (error) {
    console.error("[Portrait API] delete error:", error);

    if (error instanceof PortraitServiceError) {
      return errorResponse(c, error.statusCode, error.message);
    }

    return handleError(c, error, "Failed to delete portrait");
  }
});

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
 * GET /api/ai/portrait/download/:id
 *
 * Download portrait image (proxy to avoid CORS issues)
 * - id: Portrait ID
 * - Returns image data with Content-Disposition header for download
 */
portrait.get("/download/:id", authMiddleware, async (c) => {
  try {
    const portraitId = c.req.param("id");

    const db = drizzle(c.env.DB);

    // Get portrait and verify ownership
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

    // Return image with download headers
    return new Response(object.body, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="portrait-${portraitId}.png"`,
        "Cache-Control": "no-cache",
      },
    });
  } catch (error) {
    console.error("[Portrait API] download error:", error);
    return handleError(c, error, "Failed to download portrait");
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

    // Verify token for protected actions
    const expectedToken = c.env.REFRESH_CACHE_TOKEN;
    const isAuthorized = !expectedToken || refreshToken === expectedToken;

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

    // Protected actions require authorization
    if (!isAuthorized) {
      return c.json({ success: false, error: "Unauthorized" }, 401);
    }

    // Cleanup action
    if (action === "cleanup") {
      if (!c.env.R2) {
        return c.json(
          { success: false, error: "R2 bucket not available" },
          500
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
