import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const subscription = new Hono<{ Bindings: Bindings }>();

// GET /api/subscription/plans - Get available plans (public)
subscription.get("/plans", async (c) => {
  return c.json({
    plans: [
      {
        id: "free",
        name: "Free",
        price: 0,
        features: ["3 templates", "Basic export"],
      },
      {
        id: "pro",
        name: "Pro",
        price: 999, // cents
        features: ["All templates", "Custom backgrounds", "AI descriptions"],
      },
    ],
  });
});

// Protected routes below require authentication
// GET /api/subscription - Get current subscription status
subscription.get("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  return c.json({
    subscription: null,
    plan: "free",
    features: {
      maxTemplates: 3,
      customBackgrounds: false,
      aiDescriptions: false,
    },
    message: "Subscription status - Implementation pending",
  });
});

// POST /api/subscription/checkout - Create checkout session
subscription.post("/checkout", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{ planId: string }>();

  return c.json({
    checkoutUrl: null,
    sessionId: null,
    message: "Checkout session - Implementation pending",
  });
});

// POST /api/subscription/cancel - Cancel subscription
subscription.post("/cancel", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  return c.json({
    success: true,
    cancelAt: null,
    message: "Subscription cancellation - Implementation pending",
  });
});

export { subscription };
