import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { createStripeClient } from "../../services/stripe/client";
import { createAuth } from "../../auth";
import Stripe from "stripe";
import { errorResponse, handleError, HttpStatus } from "../utils/response";

const stripe = new Hono<{ Bindings: Bindings }>();

// Handler for creating Stripe checkout session
async function createCheckoutHandler(c: any) {
  try {
    // Verify authentication
    const auth = createAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });

    if (!session?.user?.id) {
      return errorResponse(c, HttpStatus.UNAUTHORIZED, "Unauthorized");
    }

    const { priceId, successUrl, cancelUrl, interval } = await c.req.json();

    if (!priceId) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "Price ID is required");
    }

    const stripeClient = createStripeClient(c.env.STRIPE_SECRET_KEY);

    // Validate price exists and is active
    try {
      const price = await stripeClient.prices.retrieve(priceId);
      if (!price.active) {
        return errorResponse(
          c,
          HttpStatus.BAD_REQUEST,
          "Selected plan is not available"
        );
      }
    } catch {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "Invalid price ID");
    }

    // Check for existing active subscription
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const existingSubscription = await subscriptionService.getUserSubscription(
      session.user.id
    );
    if (existingSubscription && existingSubscription.planId !== "free") {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "You already have an active subscription"
      );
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
      return errorResponse(
        c,
        HttpStatus.INTERNAL_SERVER_ERROR,
        "Failed to create checkout session"
      );
    }

    return c.json({
      url: checkoutSession.url,
      sessionId: checkoutSession.id,
    });
  } catch (error) {
    return handleError(c, error, "Failed to create checkout");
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
      return errorResponse(c, HttpStatus.UNAUTHORIZED, "Unauthorized");
    }

    const { returnUrl } = await c.req.json();

    const stripeClient = createStripeClient(c.env.STRIPE_SECRET_KEY);

    // Get user's Stripe customer ID from subscription
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );

    const userSubscription = await subscriptionService.getUserSubscription(
      session.user.id
    );

    if (!userSubscription) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "No active subscription found"
      );
    }

    // Check for dev/test subscriptions without real Stripe data
    if (!userSubscription.stripeCustomerId || userSubscription.stripeCustomerId === "null") {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "This subscription was created in development mode and cannot be managed through Stripe"
      );
    }

    // Create portal session
    const portalSession = await stripeClient.billingPortal.sessions.create({
      customer: userSubscription.stripeCustomerId,
      return_url: returnUrl || `${c.env.APP_URL}/dashboard`,
    });

    return c.json({ url: portalSession.url });
  } catch (error) {
    return handleError(c, error, "Failed to create portal session");
  }
});

// POST /api/stripe/webhook - Handle Stripe webhook events
stripe.post("/webhook", async (c) => {
  const signature = c.req.header("stripe-signature");

  if (!signature) {
    return errorResponse(
      c,
      HttpStatus.BAD_REQUEST,
      "Missing stripe-signature header"
    );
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
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Webhook signature verification failed"
      );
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
      return errorResponse(
        c,
        HttpStatus.INTERNAL_SERVER_ERROR,
        result.error || "Webhook processing failed"
      );
    }

    return c.json({ received: true, type: event.type });
  } catch (error) {
    return handleError(c, error, "Webhook processing failed");
  }
});

export { stripe };
