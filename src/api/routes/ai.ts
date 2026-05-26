import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { AIConfigFactory, LLMClientFactory } from "../../services/llm-clients";
import { SubscriptionService } from "../../services/stripe/subscription";
import { errorResponse, HttpStatus } from "../utils/response";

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
    const providerStatus = AIConfigFactory.getProviderStatus(c.env);
    const textConfigured = providerStatus.deepseek.configured;
    let textHealthy = textConfigured;

    if (textConfigured) {
      try {
        const config = AIConfigFactory.createConfig(c.env);
        const client = LLMClientFactory.createPrimary(config);
        textHealthy = client !== null;
      } catch {
        textHealthy = false;
      }
    }

    const isHealthy = textHealthy;

    return c.json({
      status: isHealthy ? "healthy" : "unhealthy",
      provider: providerStatus.primary,
      textProvider: providerStatus.primary,
      deepseekConfigured: providerStatus.deepseek.configured,
      imageGenerationAvailable: providerStatus.imageGenerationAvailable,
      message: !textConfigured
        ? "DEEPSEEK_API_KEY is not configured"
        : !providerStatus.imageGenerationAvailable
          ? "Image generation keys not configured (Analysis still works)"
          : undefined,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return c.json(
      {
        status: "unhealthy",
        error: error instanceof Error ? error.message : "Unknown error",
        deepseekConfigured: !!c.env.DEEPSEEK_API_KEY,
        imageGenerationAvailable:
          !!c.env.OPENROUTER_API_KEY || !!c.env.AI_GATEWAY_API_KEY,
        timestamp: new Date().toISOString(),
      },
      500
    );
  }
});

// =================================================================
// Note: AI Analysis endpoints have been moved to /api/ai/analysis/*
// =================================================================
// The following endpoints are now handled by analysis.ts:
// - POST /api/ai/analysis/trigger
// - GET /api/ai/analysis/status
// - GET /api/ai/analysis/detail
// - GET /api/ai/analysis/history
// - POST /api/ai/analysis/reset
// =================================================================

export { ai };
