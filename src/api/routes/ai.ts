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
    const config = AIConfigFactory.createConfig(c.env);
    const client = LLMClientFactory.createPrimary(config);

    // Simple health check - try to create client
    const isHealthy = client !== null;

    return c.json({
      status: isHealthy ? "healthy" : "unhealthy",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return c.json(
      {
        status: "unhealthy",
        error: error instanceof Error ? error.message : "Unknown error",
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
