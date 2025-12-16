import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import {
  AIConfigFactory,
  LLMClientFactory,
  PipelineOrchestrator,
  type PipelineInput,
  type GitHubUserInput,
  type MultiDimensionScoreInput,
} from "../../services/ai-brief";
import { BriefService } from "../../services/ai-brief/brief-service";
import { StreamingService } from "../../services/ai-brief/streaming";
import { ProTraitService } from "../../services/ai-portrait/portrait-service";
import type { ProTraitPipelineInput } from "../../services/ai-portrait";
import { SubscriptionService } from "../../services/stripe/subscription";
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
// SSE Event Types
// =================================================================

interface SSEEvent {
  type:
    | "stage_start"
    | "stage_progress"
    | "stage_complete"
    | "content_chunk"
    | "complete"
    | "error";
  stage: string;
  data: {
    content?: string;
    progress?: number;
    metadata?: Record<string, unknown>;
    error?: string;
  };
  timestamp: number;
  sessionId: string;
}

// Helper to create SSE event
function createSSEEvent(
  type: SSEEvent["type"],
  stage: string,
  data: SSEEvent["data"],
  sessionId: string
): SSEEvent {
  return {
    type,
    stage,
    data,
    timestamp: Date.now(),
    sessionId,
  };
}

// GET /api/ai/stream - Stream AI description generation (also supports POST)
ai.get("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const sessionId = crypto.randomUUID();

  return streamSSE(c, async (stream) => {
    try {
      // Stage: Initialize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_start",
            "initialize",
            { progress: 0 },
            sessionId
          )
        ),
      });

      // Stage: Analyze
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "analyzer", { progress: 10 }, sessionId)
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "analyzer",
            { progress: 40, metadata: { analyzed: true } },
            sessionId
          )
        ),
      });

      // Stage: Generate
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "writer", { progress: 50 }, sessionId)
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "content_chunk",
            "writer",
            { content: "This is a placeholder ", progress: 60 },
            sessionId
          )
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "content_chunk",
            "writer",
            { content: "AI-generated description.", progress: 80 },
            sessionId
          )
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "writer",
            { progress: 90 },
            sessionId
          )
        ),
      });

      // Complete
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "complete",
            "done",
            {
              content: "This is a placeholder AI-generated description.",
              progress: 100,
            },
            sessionId
          )
        ),
      });

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "error",
            "error",
            { error: "Generation failed", progress: 0 },
            sessionId
          )
        ),
      });
    }
  });
});

// POST /api/ai/stream - Stream AI description generation (with options)
ai.post("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    sessionId?: string;
    githubData?: unknown;
    githubExtendedData?: unknown;
    style?: string;
    forceRegenerate?: boolean;
    options?: {
      optimizationEnabled?: boolean;
      enableStreaming?: boolean;
      unifiedLogging?: boolean;
    };
  }>();

  const sessionId = body.sessionId || crypto.randomUUID();

  return streamSSE(c, async (stream) => {
    try {
      // Stage: Initialize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_start",
            "initialize",
            { progress: 0, metadata: { userId: user.id, style: body.style } },
            sessionId
          )
        ),
      });

      // Stage: Analyzer
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "analyzer", { progress: 10 }, sessionId)
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_progress",
            "analyzer",
            { progress: 25 },
            sessionId
          )
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "analyzer",
            {
              progress: 40,
              metadata: {
                codeArchitect: { score: 75, percentage: 75 },
                communityBuilder: { score: 60, percentage: 60 },
              },
            },
            sessionId
          )
        ),
      });

      // Stage: Writer
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "writer", { progress: 50 }, sessionId)
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      // Content chunks
      const chunks = [
        "This developer ",
        "demonstrates strong ",
        "technical expertise ",
        "with a passion for ",
        "open source contribution.",
      ];

      let progress = 55;
      for (const chunk of chunks) {
        await stream.writeSSE({
          data: JSON.stringify(
            createSSEEvent(
              "content_chunk",
              "writer",
              { content: chunk, progress },
              sessionId
            )
          ),
        });
        progress += 8;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "writer",
            { progress: 90 },
            sessionId
          )
        ),
      });

      // Stage: Finalize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "finalize", { progress: 95 }, sessionId)
        ),
      });

      const finalDescription =
        "This developer demonstrates strong technical expertise with a passion for open source contribution.";

      // Complete event
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "complete",
            "done",
            {
              content: finalDescription,
              progress: 100,
              metadata: {
                generatedAt: Date.now(),
                style: body.style || "default",
              },
            },
            sessionId
          )
        ),
      });

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      console.error("AI stream error:", error);
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "error",
            "error",
            {
              error:
                error instanceof Error ? error.message : "Generation failed",
              progress: 0,
            },
            sessionId
          )
        ),
      });
    }
  });
});

/**
 * GET /api/ai/description - Get current AI description
 *
 * @deprecated Use GET /api/ai/brief/status instead
 * This endpoint is maintained for backward compatibility.
 * Returns the tagline from the latest AI Brief as the description.
 */
ai.get("/description", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const briefService = new BriefService(c.env.DB, c.env);
    const status = await briefService.getStatus(user.id, false);

    if (status.brief) {
      return c.json({
        description: status.brief.tagline,
        generatedAt: Date.now(),
        style: status.brief.promptVersion,
        status: status.status,
      });
    }

    return c.json({
      description: null,
      generatedAt: null,
      style: null,
      status: status.status,
    });
  } catch (error) {
    console.error("Failed to get AI description:", error);
    return c.json({
      description: null,
      generatedAt: null,
      style: null,
      error:
        error instanceof Error ? error.message : "Failed to fetch description",
    });
  }
});

/**
 * POST /api/ai/description/custom - Save custom description
 *
 * @deprecated Custom descriptions are not supported in the new AI Brief system.
 * This endpoint returns a deprecation notice.
 */
ai.post("/description/custom", authMiddleware, async (c) => {
  return c.json(
    {
      success: false,
      error:
        "This endpoint is deprecated. Custom descriptions are not supported in AI Brief. Use the regenerate feature for Pro users instead.",
    },
    HttpStatus.GONE
  );
});

// =================================================================
// AI Brief Endpoints (PRD-05)
// =================================================================

/**
 * POST /api/ai/brief/trigger - Trigger AI brief generation
 *
 * Triggers brief generation for the authenticated user.
 * Called silently after data refresh or manually by Pro users.
 */
ai.post("/brief/trigger", authMiddleware, async (c) => {
  console.log("[AI Route] POST /brief/trigger - Request received");
  try {
    const { user } = c.get("auth");
    console.log(`[AI Route] User authenticated: ${user.id}`);

    const body = await c.req.json<{
      userData: GitHubUserInput;
      scores: MultiDimensionScoreInput;
      reason?: "data_refresh" | "manual";
      locale?: "en" | "zh";
    }>();
    console.log(
      `[AI Route] Request body parsed: reason=${body.reason}, locale=${body.locale}`
    );

    // Validate required fields
    if (!body.userData || !body.scores) {
      console.log("[AI Route] Validation failed: Missing userData or scores");
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Missing userData or scores"
      );
    }

    console.log("[AI Route] Creating BriefService...");
    const briefService = new BriefService(c.env.DB, c.env);

    const input: PipelineInput = {
      userData: body.userData,
      scores: body.scores,
      locale: body.locale || "en",
    };

    console.log("[AI Route] Calling briefService.trigger with waitUntil...");
    // NOTE: We must attach long-running async work to the request lifecycle via waitUntil
    // to reduce the risk of the Worker being terminated before the pipeline finishes.
    const result = await briefService.trigger(
      user.id,
      input,
      body.reason || "data_refresh",
      false, // syncMode - do NOT block the request
      c.executionCtx.waitUntil.bind(c.executionCtx)
    );
    console.log(
      `[AI Route] Trigger result: status=${result.status}, briefId=${result.briefId}`
    );

    return c.json({
      success: true,
      status: result.status,
      briefId: result.briefId,
    });
  } catch (error) {
    console.error("[AI Route] Brief trigger failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error
        ? error.message
        : "Failed to trigger brief generation"
    );
  }
});

/**
 * POST /api/ai/brief/reset - Reset stuck brief (DEBUG only)
 *
 * Resets stuck or problematic brief records to "failed" so a new one can be created.
 *
 * Query parameters:
 * - `all` (optional): If "true", resets all brief records regardless of status.
 *                     Otherwise, only resets "generating" status records.
 *
 * For local debugging only.
 */
ai.post("/brief/reset", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const resetAll = c.req.query("all") === "true";

    console.log(
      `[AI Brief Debug] Resetting brief for user ${user.id}, resetAll=${resetAll}`
    );

    const db = drizzle(c.env.DB);
    const now = Date.now();

    // Get current brief records
    const existingBriefs = await db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, user.id));

    console.log(
      `[AI Brief Debug] Found ${existingBriefs.length} brief record(s) for user ${user.id}`
    );

    if (existingBriefs.length === 0) {
      return c.json({
        success: true,
        message: "No brief records found to reset.",
      });
    }

    // Build where condition based on resetAll flag
    const whereCondition = resetAll
      ? eq(aiPortraits.userId, user.id)
      : and(
          eq(aiPortraits.userId, user.id),
          eq(aiPortraits.status, "generating")
        );

    // Update records based on condition
    const result = await db
      .update(aiPortraits)
      .set({
        status: "failed",
        errorMessage: resetAll
          ? "Manually reset for debugging (all records)"
          : "Manually reset for debugging (stuck generating)",
        updatedAt: now,
      })
      .where(whereCondition);
    const affectedCount = existingBriefs.filter((b) =>
      resetAll ? true : b.status === "generating"
    ).length;

    console.log(
      `[AI Brief Debug] Brief reset completed for user ${user.id}, affected ${affectedCount} record(s)`
    );

    return c.json({
      success: true,
      message: `Brief reset completed. ${affectedCount} record(s) marked as failed. You can now trigger a new generation.`,
      affectedCount,
    });
  } catch (error) {
    console.error("[AI Brief Debug] Brief reset failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to reset brief"
    );
  }
});

/**
 * POST /api/ai/brief/trigger-sync - Trigger AI brief generation (SYNC mode for debugging)
 *
 * Same as /trigger but runs pipeline synchronously.
 * Use this for local debugging when background tasks don't work.
 */
ai.post("/brief/trigger-sync", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const body = await c.req.json<{
      userData: GitHubUserInput;
      scores: MultiDimensionScoreInput;
      reason?: "data_refresh" | "manual";
      locale?: "en" | "zh";
    }>();

    // Validate required fields
    if (!body.userData || !body.scores) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Missing userData or scores"
      );
    }

    console.log(`[AI Brief Debug] Starting SYNC trigger for user ${user.id}`);

    const briefService = new BriefService(c.env.DB, c.env);

    const input: PipelineInput = {
      userData: body.userData,
      scores: body.scores,
      locale: body.locale || "en",
    };

    // Use syncMode = true for debugging
    const result = await briefService.trigger(
      user.id,
      input,
      body.reason || "data_refresh",
      true // syncMode
    );

    // After sync completion, get the latest status
    const status = await briefService.getStatus(user.id, false);

    console.log(
      `[AI Brief Debug] SYNC trigger completed with status: ${status.status}`
    );

    return c.json({
      success: true,
      status: status.status,
      briefId: result.briefId,
      brief: status.brief,
      error: status.error,
    });
  } catch (error) {
    console.error("Brief trigger-sync failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error
        ? error.message
        : "Failed to trigger brief generation"
    );
  }
});

/**
 * GET /api/ai/brief/status - Get current brief status
 *
 * Returns the current brief status and content if ready.
 * Also includes regeneration eligibility for Pro users.
 */
ai.get("/brief/status", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    // Check Pro subscription status
    const isPro = await checkProStatus(c.env.DB, user.id);

    const briefService = new BriefService(c.env.DB, c.env);
    const status = await briefService.getStatus(user.id, isPro);

    return c.json({
      success: true,
      ...status,
    });
  } catch (error) {
    console.error("Brief status check failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get brief status"
    );
  }
});

/**
 * GET /api/ai/brief/stream - Stream AI brief generation (Pro only)
 *
 * SSE endpoint for real-time brief generation.
 * Pro users can use this for manual regeneration with live progress.
 */
ai.get("/brief/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  // Check Pro status
  const isPro = await checkProStatus(c.env.DB, user.id);
  if (!isPro) {
    return errorResponse(
      c,
      HttpStatus.FORBIDDEN,
      "Pro subscription required for streaming regeneration"
    );
  }

  // Check daily limit via BriefService
  const briefService = new BriefService(c.env.DB, c.env);
  const status = await briefService.getStatus(user.id, true);
  if (!status.canRegenerate) {
    const nextTime = status.nextRegenerateAt
      ? new Date(status.nextRegenerateAt).toISOString()
      : "tomorrow";
    return errorResponse(
      c,
      HttpStatus.TOO_MANY_REQUESTS,
      `Daily regeneration limit reached. Next available: ${nextTime}`
    );
  }

  return streamSSE(c, async (stream) => {
    const streamingService = new StreamingService();
    const sessionId = streamingService.getSessionId();

    try {
      // Get user data from query params or use cached data
      const userDataParam = c.req.query("userData");
      const scoresParam = c.req.query("scores");

      if (!userDataParam || !scoresParam) {
        await stream.writeSSE({
          data: StreamingService.serialize(
            streamingService.createErrorEvent(
              "Missing userData or scores parameters"
            )
          ),
        });
        return;
      }

      let userData: GitHubUserInput;
      let scores: MultiDimensionScoreInput;

      try {
        userData = JSON.parse(decodeURIComponent(userDataParam));
        scores = JSON.parse(decodeURIComponent(scoresParam));
      } catch {
        await stream.writeSSE({
          data: StreamingService.serialize(
            streamingService.createErrorEvent(
              "Invalid userData or scores format"
            )
          ),
        });
        return;
      }

      // Create LLM client
      const config = AIConfigFactory.createConfig(c.env);
      const client = LLMClientFactory.createPrimary(config);

      // Create pipeline
      const orchestrator = new PipelineOrchestrator(client);

      // Set up progress callback
      orchestrator.setProgressCallback(async (progress) => {
        await stream.writeSSE({
          data: StreamingService.serialize(
            streamingService.createStageProgress(progress)
          ),
        });
      });

      // Send start event
      await stream.writeSSE({
        data: StreamingService.serialize(
          streamingService.createStageStart("analyzer", "Starting analysis...")
        ),
      });

      // Execute pipeline
      const input: PipelineInput = {
        userData,
        scores,
        locale: (c.req.query("locale") as "en" | "zh") || "en",
      };

      const result = await orchestrator.execute(input);

      if (result.status === "success" && result.writer) {
        // Save result directly to database (avoid redundant pipeline execution)
        const briefService = new BriefService(c.env.DB, c.env);
        await briefService.saveBriefResult(
          user.id,
          {
            tagline: result.writer.tagline.en,
            taglineZh: result.writer.tagline.zh,
            why: result.writer.why.en,
            whyZh: result.writer.why.zh,
            imagePrompt: result.writer.imagePrompt,
            promptVersion: result.writer.promptVersion,
          },
          input.locale || "en"
        );

        // Send complete event
        await stream.writeSSE({
          data: StreamingService.serialize(
            streamingService.createCompleteEvent({
              tagline: result.writer.tagline.en,
              taglineZh: result.writer.tagline.zh,
              why: result.writer.why.en,
              whyZh: result.writer.why.zh,
              imagePrompt: result.writer.imagePrompt,
              promptVersion: result.writer.promptVersion,
              locale: input.locale || "en",
            })
          ),
        });
      } else {
        // Send error event
        await stream.writeSSE({
          data: StreamingService.serialize(
            streamingService.createErrorEvent(
              result.error || "Generation failed"
            )
          ),
        });
      }

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      console.error("Brief stream error:", error);
      await stream.writeSSE({
        data: StreamingService.serialize(
          streamingService.createErrorEvent(
            error instanceof Error ? error.message : "Stream failed"
          )
        ),
      });
    }
  });
});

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
// AI ProTrait Endpoints (四阶段流水线)
// =================================================================

/**
 * POST /api/ai/portrait/trigger - 触发 ProTrait 生成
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

    console.log("[AI Route] Creating ProTraitService...");
    const portraitService = new ProTraitService(c.env.DB, c.env);

    const input: ProTraitPipelineInput = {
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

    return c.json({
      success: true,
      status: result.status,
      portraitId: result.portraitId,
    });
  } catch (error) {
    console.error("[AI Route] ProTrait trigger failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error
        ? error.message
        : "Failed to trigger ProTrait generation"
    );
  }
});

/**
 * GET /api/ai/portrait/status - 获取 ProTrait 状态
 *
 * 返回当前 ProTrait 状态和最终文案（如果已完成）
 */
ai.get("/portrait/status", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");

    // 检查 Pro 订阅状态
    const isPro = await checkProStatus(c.env.DB, user.id);

    const portraitService = new ProTraitService(c.env.DB, c.env);
    const status = await portraitService.getStatus(user.id, isPro);

    return c.json({
      success: true,
      ...status,
    });
  } catch (error) {
    console.error("[AI Route] ProTrait status check failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get ProTrait status"
    );
  }
});

/**
 * GET /api/ai/portrait/detail - 获取 ProTrait 详情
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

    const portraitService = new ProTraitService(c.env.DB, c.env);
    const detail = await portraitService.getDetail(user.id);

    if (!detail) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "No ProTrait record found");
    }

    return c.json({
      success: true,
      ...detail,
    });
  } catch (error) {
    console.error("[AI Route] ProTrait detail fetch failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to get ProTrait detail"
    );
  }
});

/**
 * POST /api/ai/portrait/reset - 重置 ProTrait（调试用）
 *
 * 将卡住的 generating 状态重置为 failed
 */
ai.post("/portrait/reset", authMiddleware, async (c) => {
  try {
    const { user } = c.get("auth");
    const resetAll = c.req.query("all") === "true";

    console.log(
      `[AI ProTrait Debug] Resetting portrait for user ${user.id}, resetAll=${resetAll}`
    );

    const db = drizzle(c.env.DB);
    const now = Date.now();

    // 获取现有记录
    const existingPortraits = await db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, user.id));

    console.log(
      `[AI ProTrait Debug] Found ${existingPortraits.length} portrait record(s) for user ${user.id}`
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
      `[AI ProTrait Debug] Portrait reset completed for user ${user.id}, affected ${affectedCount} record(s)`
    );

    return c.json({
      success: true,
      message: `ProTrait reset completed. ${affectedCount} record(s) marked as failed.`,
      affectedCount,
    });
  } catch (error) {
    console.error("[AI ProTrait Debug] Portrait reset failed:", error);
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to reset portrait"
    );
  }
});

export { ai };
