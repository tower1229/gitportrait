/**
 * AI Analysis API Routes
 *
 * Handles AI Analysis endpoints:
 * - POST /api/ai/analysis/trigger - Trigger analysis (stage 1: Analyzer)
 * - POST /api/ai/analysis/continue - Continue analysis (stages 2-4)
 * - GET /api/ai/analysis/status - Get analysis status
 * - GET /api/ai/analysis/detail - Get analysis detail
 * - GET /api/ai/analysis/history - Get analysis history
 * - POST /api/ai/analysis/reset - Reset analysis (debug)
 */

import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "@/shared/types/platform/bindings";
import { AnalysisService } from "../../services/ai-analysis";
import { AnalysisQuotaService } from "../../services/ai-analysis/analysis-quota-service";
import { errorResponse, handleError, HttpStatus, needsReauthResponse } from "../utils/response";
import { checkProStatus } from "../utils/pro-status";
import type { AnalysisPipelineInput } from "@/shared/types/ai/analysis";
import {
  createReadOnlyUserDataService,
} from "../../services/user-data-service";
import { createReadOnlyGitHubExtendedService } from "../../services/github/extended-service";
import {
  assertOwnerRouteAccess,
  NeedsReauthError,
} from "../utils/owner-github-access";
import { userSettings } from "@/services/db/schema";

// =================================================================
// Helper Functions
// =================================================================

/**
 * Get user locale from user_settings table
 */
async function getUserLocale(
  db: D1Database,
  userId: string
): Promise<"en" | "zh"> {
  try {
    const drizzleDb = drizzle(db);
    const result = await drizzleDb
      .select({
        locale: userSettings.locale,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    if (result.length > 0 && result[0].locale) {
      const locale = result[0].locale;
      // Validate locale is one of the supported values
      if (locale === "en" || locale === "zh") {
        console.log(
          `[Analysis Route] Retrieved locale from user_settings for user ${userId}: ${locale}`
        );
        return locale;
      } else {
        console.warn(
          `[Analysis Route] Invalid locale value "${locale}" for user ${userId}, using default locale: en`
        );
      }
    } else {
      console.warn(
        `[Analysis Route] No user_settings record found for user ${userId}, using default locale: en`
      );
    }
  } catch (error) {
    console.error(
      `[Analysis Route] Error getting locale for user ${userId}:`,
      error
    );
  }
  return "en"; // Default locale
}

// =================================================================
// Route Definitions
// =================================================================

const analysis = new Hono<{ Bindings: Bindings }>();

function handleOwnerAccessError(c: { json: Function }, error: unknown): Response | null {
  if (error instanceof NeedsReauthError) {
    return needsReauthResponse(c as any);
  }
  return null;
}

/**
 * POST /api/ai/analysis/trigger - Trigger analysis
 *
 * Triggers the 4-stage AI analysis pipeline:
 * 1. Analyzer - 12-item structured analysis
 * 2. Insight - Pattern recognition
 * 3. Gaze - Deep character portrait
 * 4. Writer - Creative text generation
 */
analysis.post("/trigger", authMiddleware, async (c) => {
  console.log("[Analysis Route] POST /trigger - Request received");
  try {
    const { user } = c.get("auth");
    console.log(`[Analysis Route] User authenticated: ${user.id}`);

    const body: { reason?: "data_refresh" | "manual" } = await c.req
      .json<{ reason?: "data_refresh" | "manual" }>()
      .catch(() => ({}));
    console.log(`[Analysis Route] Request body parsed: reason=${body.reason}`);

    await assertOwnerRouteAccess(c.env, user.id);

    const userDataService = createReadOnlyUserDataService(c.env.DB, c.env.KV);
    const extendedService = createReadOnlyGitHubExtendedService(
      c.env.DB,
      c.env.KV
    );

    const extendedStatus = await extendedService.checkExtendedDataStatus(user.id);
    if (!extendedStatus.coreDataValid) {
      return c.json(
        {
          success: false,
          error: "Core extended data is required before analysis",
          code: "extended_data_required",
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const userData = await userDataService.getStoredUserData(user.id);
    if (!userData) {
      return c.json(
        {
          success: false,
          error: "User GitHub data is required before analysis",
          code: "user_data_required",
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const extendedData =
      await extendedService.getStoredExtendedDataForAnalysis(user.id);
    if (!extendedData) {
      return c.json(
        {
          success: false,
          error: "Extended data is required before analysis",
          code: "extended_data_required",
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const isPro = await checkProStatus(c.env.DB, user.id);

    if (!isPro) {
      return errorResponse(
        c,
        HttpStatus.FORBIDDEN,
        "AI Analysis is a Pro feature. Upgrade to Pro to unlock!"
      );
    }

    // Check AI analysis quota
    const quotaService = new AnalysisQuotaService(c.env.DB);
    const quotaCheck = await quotaService.checkQuota(user.id, isPro);

    if (!quotaCheck.canAnalyze) {
      console.log(`[Analysis Route] Quota exhausted for user ${user.id}`);
      return errorResponse(
        c,
        HttpStatus.TOO_MANY_REQUESTS,
        quotaCheck.error || "AI analysis quota exhausted"
      );
    }

    console.log("[Analysis Route] Creating AnalysisService...");
    const analysisService = new AnalysisService(c.env.DB, c.env);

    // Get locale from user settings (single source of truth)
    const locale = await getUserLocale(c.env.DB, user.id);
    console.log(
      `[Analysis Route] Using locale: ${locale} for user ${user.id} (from user_settings)`
    );

    const input: AnalysisPipelineInput = {
      userData,
      extendedData,
      locale,
    };

    console.log(
      "[Analysis Route] Calling analysisService.trigger with waitUntil..."
    );
    // NOTE: Use waitUntil to mount long task to request lifecycle
    const result = await analysisService.trigger(
      user.id,
      input,
      body.reason || "data_refresh",
      false, // syncMode - do NOT block the request
      c.executionCtx.waitUntil.bind(c.executionCtx),
      isPro
    );
    console.log(
      `[Analysis Route] Trigger result: status=${result.status}, analysisId=${result.analysisId}`
    );

    if (result.status !== "failed" && !result.resumed) {
      try {
        await quotaService.consumeQuota(user.id, isPro);
        console.log(`[Analysis Route] Quota consumed for user ${user.id}`);
      } catch (quotaError) {
        console.error("[Analysis Route] Failed to consume quota:", quotaError);
      }
    }

    return c.json({
      success: true,
      status: result.status,
      analysisId: result.analysisId,
    });
  } catch (error) {
    console.error("[Analysis Route] Analysis trigger failed:", error);

    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;

    // 处理并发冲突错误
    if (error instanceof Error && error.message === "Analysis already running") {
      return errorResponse(
        c,
        HttpStatus.CONFLICT, // 409
        error.message
      );
    }

    // 其他错误返回 500
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to trigger analysis"
    );
  }
});

/**
 * POST /api/ai/analysis/continue - Continue analysis from ready_* status
 */
analysis.post("/continue", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const body = await c.req.json<{ analysisId: string }>();

    if (!body.analysisId) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Missing analysisId"
      );
    }

    await assertOwnerRouteAccess(c.env, user.id);

    const isPro = await checkProStatus(c.env.DB, user.id);
    if (!isPro) {
      return errorResponse(
        c,
        HttpStatus.FORBIDDEN,
        "AI Analysis is a Pro feature. Upgrade to Pro to unlock!"
      );
    }

    const locale = await getUserLocale(c.env.DB, user.id);
    const analysisService = new AnalysisService(c.env.DB, c.env);

    const result = await analysisService.continueAnalysis(
      user.id,
      body.analysisId,
      locale,
      false,
      c.executionCtx.waitUntil.bind(c.executionCtx),
      isPro
    );

    return c.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("[Analysis Route] Continue failed:", error);

    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;

    if (error instanceof Error) {
      if (error.message === "Analysis already running") {
        return errorResponse(c, HttpStatus.TOO_MANY_REQUESTS, error.message);
      }
      if (error.message === "Analysis not found") {
        return errorResponse(c, HttpStatus.NOT_FOUND, error.message);
      }
      if (error.message.includes("Cannot continue")) {
        return errorResponse(c, HttpStatus.BAD_REQUEST, error.message);
      }
    }

    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to continue analysis"
    );
  }
});

/**
 * GET /api/ai/analysis/status - Get analysis status
 *
 * Returns current analysis status and final text (if completed)
 */
analysis.get("/status", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    // Check Pro subscription status
    const isPro = await checkProStatus(c.env.DB, user.id);

    const analysisService = new AnalysisService(c.env.DB, c.env);
    const status = await analysisService.getStatus(user.id, isPro);

    return c.json({
      success: true,
      data: status,
    });
  } catch (error) {
    console.error("[Analysis Route] Get status failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get analysis status"
    );
  }
});

/**
 * GET /api/ai/analysis/detail - Get analysis detail
 *
 * Returns full analysis result including all stages
 */
analysis.get("/detail", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const analysisId = c.req.query("analysisId");

    const analysisService = new AnalysisService(c.env.DB, c.env);
    const detail = await analysisService.getDetail(
      user.id,
      analysisId || undefined
    );

    if (!detail) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Analysis not found");
    }

    return c.json({
      success: true,
      data: detail,
    });
  } catch (error) {
    console.error("[Analysis Route] Get detail failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get analysis detail"
    );
  }
});

/**
 * GET /api/ai/analysis/history - Get analysis history
 *
 * Query Parameters:
 * - limit?: number (default: 20, max: 100)
 * - cursor?: string (pagination cursor)
 * - status?: "all" | "in_progress" | "done" | "failed" (default: "all")
 * - timeRange?: "all" | "7d" | "30d" | "90d" (default: "all")
 *
 * Returns paginated list of analysis history
 */
analysis.get("/history", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const cursor = c.req.query("cursor");
    const limit = parseInt(c.req.query("limit") || "20", 10);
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

    const analysisService = new AnalysisService(c.env.DB, c.env);
    const history = await analysisService.getHistory(
      user.id,
      cursor || undefined,
      limit,
      status,
      timeRange
    );

    return c.json({
      success: true,
      ...history,
    });
  } catch (error) {
    console.error("[Analysis Route] Get history failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get analysis history"
    );
  }
});

/**
 * POST /api/ai/analysis/reset - Reset analysis (debug)
 *
 * Resets the status of a specific analysis or all in-progress analyses for the user to 'failed'.
 * Useful for debugging stuck generations.
 */
analysis.post("/reset", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const analysisId = c.req.query("id"); // Optional: reset specific analysis

    const analysisService = new AnalysisService(c.env.DB, c.env);

    if (analysisId && typeof analysisId === "string") {
      await analysisService.deleteAnalysis(user.id, analysisId);
      return c.json({
        success: true,
        message: `Analysis ${analysisId} deleted.`,
      });
    } else {
      await analysisService.reset(user.id);
      return c.json({
        success: true,
        message: "All analyses reset.",
      });
    }
  } catch (error) {
    console.error("[Analysis Route] Analysis reset failed:", error);
    return handleError(c, error, "Failed to reset analysis");
  }
});

/**
 * DELETE /api/ai/analysis/:id - Delete analysis record
 *
 * Deletes a specific analysis record for the user.
 *
 * Response:
 * - success: boolean
 */
analysis.delete("/:id", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const analysisId = c.req.param("id");

    const analysisService = new AnalysisService(c.env.DB, c.env);
    const success = await analysisService.deleteAnalysis(user.id, analysisId);

    if (!success) {
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        "Analysis not found or not authorized"
      );
    }

    return c.json({
      success: true,
      message: "Analysis deleted successfully",
    });
  } catch (error) {
    console.error("[Analysis Route] Delete analysis failed:", error);
    return handleError(c, error, "Failed to delete analysis");
  }
});

export { analysis };
