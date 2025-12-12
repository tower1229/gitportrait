import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { createSubscriptionService } from "../../services/stripe/subscription";

const subscription = new Hono<{ Bindings: Bindings }>();

// GET /api/subscription/plans - Get available subscription plans
subscription.get("/plans", async (c) => {
  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const plans = await subscriptionService.getPlans();

    // If no plans in database, return default plans
    if (!plans.length) {
      return c.json({
        success: true,
        plans: [
          {
            id: "free",
            name: "Free",
            description: "Basic access to GitPortrait",
            price: 0,
            interval: "month",
            features: [
              "Basic GitHub card",
              "Public profile sharing",
              "Standard templates",
            ],
            isActive: true,
          },
          {
            id: "pro",
            name: "Pro",
            description: "Enhanced features for serious developers",
            price: 9.99,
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
            id: "premium",
            name: "Premium",
            description: "Everything for power users",
            price: 19.99,
            interval: "month",
            features: [
              "All Pro features",
              "Custom branding",
              "API access",
              "Extended analytics",
              "Dedicated support",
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
    console.error("Error fetching subscription plans:", error);
    return c.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch plans",
      },
      500
    );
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
      plan: userSubscription.planId,
      status: userSubscription.status,
    });
  } catch (error) {
    console.error("Error fetching user subscription:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch subscription",
      },
      500
    );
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
    return c.json({ error: "Plan ID is required" }, 400);
  }

  try {
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const baseUrl =
      c.env.APP_URL || "https://gitportrait.refined-x.workers.dev";

    const result = await subscriptionService.createCheckoutSession(
      user.id,
      body.planId,
      body.isYearly || false,
      `${baseUrl}/dashboard?subscription=success`,
      `${baseUrl}/dashboard?subscription=canceled`
    );

    if (result.error || !result.url) {
      return c.json(
        { error: result.error || "Failed to create checkout session" },
        500
      );
    }

    return c.json({
      success: true,
      checkoutUrl: result.url,
    });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to create checkout",
      },
      500
    );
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
      return c.json(
        { error: result.error || "Failed to cancel subscription" },
        500
      );
    }

    return c.json({
      success: true,
      message: "Subscription canceled successfully",
    });
  } catch (error) {
    console.error("Error canceling subscription:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to cancel subscription",
      },
      500
    );
  }
});

export { subscription };
