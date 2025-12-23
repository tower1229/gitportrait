import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { normalizePlanId, toPlanKey } from "../../shared/constants/subscription";

const subscription = new Hono<{ Bindings: Bindings }>();

// GET /api/subscription/plans - Get available subscription plans
subscription.get("/plans", async (c) => {
  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    let plans = await subscriptionService.getPlans();

    // Filter out plans without stripePriceId (legacy/invalid plans)
    plans = plans.filter((plan) => plan.stripePriceId != null);

    // If no valid plans in database, return default plans (prices in cents)
    if (!plans.length) {
      return c.json({
        success: true,
        plans: [
          {
            id: "free",
            name: "Free",
            description: "Basic access to GitPortrait",
            price: 0,
            currency: "USD",
            interval: "month",
            features: [
              "Basic GitHub card",
              "Public profile sharing",
              "Standard templates",
            ],
            isActive: true,
          },
          {
            id: "pro_month",
            name: "Pro",
            description: "Enhanced features for serious developers",
            price: 900, // $9.00 in cents
            currency: "USD",
            interval: "month",
            features: [
              "All Free features",
              "AI-powered descriptions",
              "Custom backgrounds",
              "Advanced templates",
              "Priority support",
            ],
            isActive: true,
          },
          {
            id: "pro_year",
            name: "Pro",
            description: "Enhanced features for serious developers",
            price: 3600, // $36.00 in cents (yearly)
            currency: "USD",
            interval: "year",
            features: [
              "All Free features",
              "AI-powered descriptions",
              "Custom backgrounds",
              "Advanced templates",
              "Priority support",
            ],
            isActive: true,
          },
        ],
      });
    }

    return c.json({
      success: true,
      plans,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch plans");
  }
});

// Handler for getting current user's subscription status
async function getSubscriptionStatus(c: any) {
  const { user } = c.get("auth");

  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const userSubscription = await subscriptionService.getUserSubscription(
      user.id
    );

    if (!userSubscription) {
      return c.json({
        success: true,
        subscription: null,
        plan: "free",
        status: "none",
      });
    }

    return c.json({
      success: true,
      subscription: {
        id: userSubscription.id,
        planId: userSubscription.planId,
        status: userSubscription.status,
        currentPeriodStart: userSubscription.currentPeriodStart,
        currentPeriodEnd: userSubscription.currentPeriodEnd,
        isActive:
          userSubscription.status === "active" &&
          userSubscription.currentPeriodEnd > Date.now(),
      },
      plan: normalizePlanId(userSubscription.planId),
      status: userSubscription.status,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch subscription");
  }
}

// GET /api/subscription - Get current user's subscription status
subscription.get("/", authMiddleware, getSubscriptionStatus);

// GET /api/subscription/status - Alias for subscription status
subscription.get("/status", authMiddleware, getSubscriptionStatus);

// POST /api/subscription/checkout - Create checkout session
subscription.post("/checkout", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    planId: string;
    isYearly?: boolean;
  }>();

  if (!body.planId) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "Plan ID is required");
  }

  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const baseUrl =
      c.env.APP_URL || "https://gitportrait.refined-x.workers.dev";

    const basePlanId = normalizePlanId(body.planId);
    if (basePlanId === "free") {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "Invalid plan");
    }

    const interval = body.isYearly ? "year" : "month";
    const planKey = toPlanKey(basePlanId, interval);

    const result = await subscriptionService.createCheckoutSession(
      user.id,
      planKey,
      body.isYearly || false,
      `${baseUrl}/dashboard?subscription=success`,
      `${baseUrl}/dashboard?subscription=canceled`
    );

    if (result.error || !result.url) {
      return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, result.error || "Failed to create checkout session");
    }

    return c.json({
      success: true,
      checkoutUrl: result.url,
    });
  } catch (error) {
    return handleError(c, error, "Failed to create checkout");
  }
});

// POST /api/subscription/cancel - Cancel subscription
subscription.post("/cancel", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const result = await subscriptionService.cancelSubscription(user.id);

    if (!result.success) {
      return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, result.error || "Failed to cancel subscription");
    }

    return c.json({
      success: true,
      message: "Subscription canceled successfully",
    });
  } catch (error) {
    return handleError(c, error, "Failed to cancel subscription");
  }
});

export { subscription };
