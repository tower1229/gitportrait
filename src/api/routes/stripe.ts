import { Hono } from "hono";
import type { Bindings } from "../../worker/index";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { createStripeClient } from "../../services/stripe/client";
import Stripe from "stripe";

const stripe = new Hono<{ Bindings: Bindings }>();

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
