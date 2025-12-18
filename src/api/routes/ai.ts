import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { AIConfigFactory, LLMClientFactory } from "../../services/llm-clients";
import { PortraitService } from "../../services/ai-portrait/portrait-service";
import type { PortraitPipelineInput } from "../../services/ai-portrait";
import { SubscriptionService } from "../../services/stripe/subscription";
import { AnalysisQuotaService } from "../../services/portrait/analysis-quota-service";
import { errorResponse, HttpStatus } from "../utils/response";
import { drizzle } from "drizzle-orm/d1";
import { eq, and } from "drizzle-orm";
import { aiPortraits } from "../../services/db/schema";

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

const ai = new Hono<{ Bindings: Bindings }>();

// =================================================================
// AI Health & Debug Endpoints
// =================================================================

/**
 * GET /api/ai/health - Check AI provider health status
 *
 * Public endpoint to verify AI provider availability.
 */
ai.get("/health", async (c) => {
  try {
    // Get provider status from configuration
    const providerStatus = AIConfigFactory.getProviderStatus(c.env);

    // If no provider configured, return error
    if (!providerStatus.primary) {
      return c.json(
        {
          status: "error",
          message: "No AI provider configured",
          providers: providerStatus,
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    // Build config and check health
    const config = AIConfigFactory.createConfig(c.env);
    const healthResult = await LLMClientFactory.checkHealth(config);

    return c.json({
      status: healthResult.primary.healthy ? "healthy" : "degraded",
      providers: {
        primary: healthResult.primary,
        fallback: healthResult.fallback,
      },
      configuration: {
        model: config.llm.model,
        timeout: config.defaultTimeout,
      },
    });
  } catch (error) {
    console.error("AI health check failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Health check failed"
    );
  }
});

/**
 * GET /api/ai/test-llm - Debug endpoint to test LLM call directly
 */
ai.get("/test-llm", async (c) => {
  try {
    console.log("[AI Test] Starting LLM test...");

    const config = AIConfigFactory.createConfig(c.env);
    console.log("[AI Test] Config created, provider:", config.llm.provider);

    const client = LLMClientFactory.createPrimary(config);
    console.log("[AI Test] Client created");

    const response = await client.chat({
      messages: [{ role: "user", content: "Say hello in one word" }],
      max_tokens: 10,
      timeout: 30000,
    });

    console.log("[AI Test] LLM call successful");

    return c.json({
      success: true,
      response: response.choices[0]?.message?.content,
      model: response.model,
      tokens: response.usage?.total_tokens,
    });
  } catch (error) {
    console.error("[AI Test] LLM test failed:", error);
    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        stack: error instanceof Error ? error.stack : undefined,
      },
      500
    );
  }
});

// =================================================================
// AI Portrait Endpoints (四阶段流水线)
// =================================================================

/**
 * POST /api/ai/portrait/trigger - 触发 Portrait 生成
 *
 * 触发四阶段 AI 分析流水线：
 * 1. Analyzer - 12项结构化分析
 * 2. DeepAnalysis - 洞见 + 凝视
 * 3. Writer - 机灵鬼文案生成
 * 4. Critic - 文案优化
 */
ai.post("/portrait/trigger", authMiddleware, async (c) => {
  console.log("[AI Route] POST /portrait/trigger - Request received");
  try {
    const { user } = c.get("auth");
    console.log(`[AI Route] User authenticated: ${user.id}`);

    const body = await c.req.json<{
      userData: any;
      extendedData: any;
      reason?: "data_refresh" | "manual";
      locale?: "en" | "zh";
    }>();
    console.log(
      `[AI Route] Request body parsed: reason=${body.reason}, locale=${body.locale}`
    );

    // 验证必需字段
    if (!body.userData || !body.extendedData) {
      console.log(
        "[AI Route] Validation failed: Missing userData or extendedData"
      );
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Missing userData or extendedData"
      );
    }

    // PRD: 检查 AI 分析配额
    const isPro = await checkProStatus(c.env.DB, user.id);
    const quotaService = new AnalysisQuotaService(c.env.DB);
    const quotaCheck = await quotaService.checkQuota(user.id, isPro);

    if (!quotaCheck.canAnalyze) {
      console.log(`[AI Route] Quota exhausted for user ${user.id}`);
      return errorResponse(
        c,
        HttpStatus.TOO_MANY_REQUESTS,
        quotaCheck.error || "AI analysis quota exhausted"
      );
    }

    console.log("[AI Route] Creating PortraitService...");
    const portraitService = new PortraitService(c.env.DB, c.env);

    const input: PortraitPipelineInput = {
      userData: body.userData,
      extendedData: body.extendedData,
      locale: body.locale || "en",
    };

    console.log("[AI Route] Calling portraitService.trigger with waitUntil...");
    // NOTE: 使用 waitUntil 将长任务挂载到请求生命周期，避免后台被提前终止
    const result = await portraitService.trigger(
      user.id,
      input,
      body.reason || "data_refresh",
      false, // syncMode - do NOT block the request
      c.executionCtx.waitUntil.bind(c.executionCtx)
    );
    console.log(
      `[AI Route] Trigger result: status=${result.status}, portraitId=${result.portraitId}`
    );

    // Consume quota on successful trigger
    if (result.status !== "failed") {
      try {
        await quotaService.consumeQuota(user.id, isPro);
        console.log(`[AI Route] Quota consumed for user ${user.id}`);
      } catch (quotaError) {
        console.error("[AI Route] Failed to consume quota:", quotaError);
      }
    }

    return c.json({
      success: true,
      status: result.status,
      portraitId: result.portraitId,
    });
  } catch (error) {
    console.error("[AI Route] Portrait trigger failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error
        ? error.message
        : "Failed to trigger Portrait generation"
    );
  }
});

/**
 * GET /api/ai/portrait/status - 获取 Portrait 状态
 *
 * 返回当前 Portrait 状态和最终文案（如果已完成）
 */
ai.get("/portrait/status", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    // 检查 Pro 订阅状态
    const isPro = await checkProStatus(c.env.DB, user.id);

    const portraitService = new PortraitService(c.env.DB, c.env);
    const status = await portraitService.getStatus(user.id, isPro);

    return c.json({
      success: true,
      ...status,
    });
  } catch (error) {
    console.error("[AI Route] Portrait status check failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get Portrait status"
    );
  }
});

/**
 * GET /api/ai/portrait/detail - 获取 Portrait 详情
 *
 * 返回完整的分析结果，包括：
 * - Analyzer 12项分析
 * - 洞见文本
 * - 画像文本
 * - Writer 原始文案
 * - Critic 优化文案
 */
ai.get("/portrait/detail", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    const portraitService = new PortraitService(c.env.DB, c.env);
    const detail = await portraitService.getDetail(user.id);

    if (!detail) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "No Portrait record found");
    }

    return c.json({
      success: true,
      ...detail,
    });
  } catch (error) {
    console.error("[AI Route] Portrait detail fetch failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get Portrait detail"
    );
  }
});

/**
 * POST /api/ai/portrait/reset - 重置 Portrait（调试用）
 *
 * 将卡住的 generating 状态重置为 failed
 */
ai.post("/portrait/reset", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const resetAll = c.req.query("all") === "true";

    console.log(
      `[AI Portrait Debug] Resetting portrait for user ${user.id}, resetAll=${resetAll}`
    );

    const db = drizzle(c.env.DB);
    const now = Date.now();

    // 获取现有记录
    const existingPortraits = await db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, user.id));

    console.log(
      `[AI Portrait Debug] Found ${existingPortraits.length} portrait record(s) for user ${user.id}`
    );

    if (existingPortraits.length === 0) {
      return c.json({
        success: true,
        message: "No portrait records found to reset.",
      });
    }

    // 构建 where 条件
    const whereCondition = resetAll
      ? eq(aiPortraits.userId, user.id)
      : and(
          eq(aiPortraits.userId, user.id),
          eq(aiPortraits.status, "generating")
        );

    // 更新记录
    await db
      .update(aiPortraits)
      .set({
        status: "failed",
        errorMessage: resetAll
          ? "Manually reset for debugging (all records)"
          : "Manually reset for debugging (stuck generating)",
        updatedAt: now,
      })
      .where(whereCondition);

    const affectedCount = existingPortraits.filter((p) =>
      resetAll ? true : p.status === "generating"
    ).length;

    console.log(
      `[AI Portrait Debug] Portrait reset completed for user ${user.id}, affected ${affectedCount} record(s)`
    );

    return c.json({
      success: true,
      message: `Portrait reset completed. ${affectedCount} record(s) marked as failed.`,
      affectedCount,
    });
  } catch (error) {
    console.error("[AI Portrait Debug] Portrait reset failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to reset portrait"
    );
  }
});

export { ai };
