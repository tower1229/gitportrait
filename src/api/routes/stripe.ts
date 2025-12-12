import { Hono } from "hono";
import type { Bindings } from "../../worker/index";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { createStripeClient } from "../../services/stripe/client";
import { createAuth } from "../../auth";
import Stripe from "stripe";

const stripe = new Hono<{ Bindings: Bindings }>();

// Handler for creating Stripe checkout session
async function createCheckoutHandler(c: any) {
  try {
    // Verify authentication
    const auth = createAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });

    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const { priceId, successUrl, cancelUrl, interval } = await c.req.json();

    if (!priceId) {
      return c.json({ error: "Price ID is required" }, 400);
    }

    const stripeClient = createStripeClient(c.env.STRIPE_SECRET_KEY);

    // Validate price exists and is active
    try {
      const price = await stripeClient.prices.retrieve(priceId);
      if (!price.active) {
        return c.json({ error: "Selected plan is not available" }, 400);
      }
    } catch {
      return c.json({ error: "Invalid price ID" }, 400);
    }

    // Check for existing active subscription
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const existingPlan = await subscriptionService.getUserPlan(session.user.id);
    if (existingPlan && existingPlan.planId !== "free") {
      return c.json({ error: "You already have an active subscription" }, 400);
    }

    // Create checkout session
    const sessionData: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      success_url:
        successUrl ||
        `${c.env.APP_URL}/dashboard?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: cancelUrl || `${c.env.APP_URL}/subscription`,
      client_reference_id: session.user.id,
      subscription_data: {
        metadata: {
          userId: session.user.id,
          planId: priceId,
          interval: interval || "month",
        },
      },
    };

    // Add customer email if available
    if (session.user.email && !session.user.email.includes("@example.com")) {
      sessionData.customer_email = session.user.email;
    }

    const checkoutSession = await stripeClient.checkout.sessions.create(
      sessionData
    );

    if (!checkoutSession.url) {
      return c.json({ error: "Failed to create checkout session" }, 500);
    }

    return c.json({
      url: checkoutSession.url,
      sessionId: checkoutSession.id,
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
}

// POST /api/stripe/create-checkout - Create Stripe checkout session
stripe.post("/create-checkout", createCheckoutHandler);

// POST /api/stripe/checkout - Alias for create-checkout
stripe.post("/checkout", createCheckoutHandler);

// POST /api/stripe/create-portal-session - Create billing portal session
stripe.post("/create-portal-session", async (c) => {
  try {
    // Verify authentication
    const auth = createAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });

    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const { returnUrl } = await c.req.json();

    const stripeClient = createStripeClient(c.env.STRIPE_SECRET_KEY);

    // Get user's Stripe customer ID from subscription
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const userPlan = await subscriptionService.getUserPlan(session.user.id);

    if (!userPlan || !userPlan.stripeCustomerId) {
      return c.json({ error: "No active subscription found" }, 400);
    }

    // Create portal session
    const portalSession = await stripeClient.billingPortal.sessions.create({
      customer: userPlan.stripeCustomerId,
      return_url: returnUrl || `${c.env.APP_URL}/dashboard`,
    });

    return c.json({ url: portalSession.url });
  } catch (error) {
    console.error("Error creating portal session:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to create portal session",
      },
      500
    );
  }
});

// POST /api/stripe/webhook - Handle Stripe webhook events
stripe.post("/webhook", async (c) => {
  const signature = c.req.header("stripe-signature");

  if (!signature) {
    return c.json({ error: "Missing stripe-signature header" }, 400);
  }

  try {
    const stripeClient = createStripeClient(c.env.STRIPE_SECRET_KEY);
    const body = await c.req.text();

    // Verify webhook signature
    let event: Stripe.Event;
    try {
      event = await stripeClient.webhooks.constructEventAsync(
        body,
        signature,
        c.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("Webhook signature verification failed:", err);
      return c.json({ error: "Webhook signature verification failed" }, 400);
    }

    console.log(`Processing Stripe event: ${event.type}`);

    // Handle the event
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const result = await subscriptionService.handleWebhookEvent(event);

    if (!result.success) {
      console.error("Failed to process webhook event:", result.error);
      return c.json({ error: result.error }, 500);
    }

    return c.json({ received: true, type: event.type });
  } catch (error) {
    console.error("Error processing webhook:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Webhook processing failed",
      },
      500
    );
  }
});

export { stripe };
