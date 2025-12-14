/**
 * Subscription Service for Hono architecture
 */

import { DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import {
  userSubscriptions,
  subscriptionPlans,
  users,
  type SubscriptionPlan,
  type UserSubscription,
} from "../db/schema";
import Stripe from "stripe";
import { createStripeClient } from "./client";
import { subscriptionPlans } from "../db/schema";

/**
 * SubscriptionService class
 */
export class SubscriptionService {
  private db: DrizzleD1Database;
  private stripe: Stripe | null = null;

  constructor(d1Binding: D1Database, stripeSecretKey?: string) {
    this.db = drizzle(d1Binding);
    if (stripeSecretKey) {
      this.stripe = createStripeClient(stripeSecretKey);
    }
  }

  /**
   * Get all active subscription plans
   */
  async getPlans(): Promise<SubscriptionPlan[]> {
    try {
      const plans = await this.db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isActive, true));

      return plans.map((plan) => ({
        ...plan,
        // Parse features from JSON string if needed
        features:
          typeof plan.features === "string"
            ? JSON.parse(plan.features)
            : plan.features,
      })) as SubscriptionPlan[];
    } catch (error) {
      console.error("Failed to get subscription plans:", error);
      return [];
    }
  }

  /**
   * Get user subscription status
   */
  async getUserSubscription(userId: string): Promise<UserSubscription | null> {
    try {
      const subscription = await this.db
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.userId, userId))
        .limit(1);

      if (!subscription.length) {
        return null;
      }

      return subscription[0];
    } catch (error) {
      console.error("Failed to get user subscription:", error);
      return null;
    }
  }

  /**
   * Create checkout session
   */
  async createCheckoutSession(
    userId: string,
    planId: string,
    isYearly: boolean = false,
    successUrl: string,
    cancelUrl: string
  ): Promise<{ url: string | null; error?: string }> {
    if (!this.stripe) {
      return { url: null, error: "Stripe not configured" };
    }

    try {
      // Block duplicate active subscriptions
      const existing = await this.getUserSubscription(userId);
      if (
        existing &&
        existing.status === "active" &&
        existing.currentPeriodEnd > Date.now()
      ) {
        return { url: null, error: "You already have an active subscription" };
      }

      // Get user
      const user = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user.length) {
        return { url: null, error: "User not found" };
      }

      // Get price ID from subscription plan config (D1)
      const expectedInterval = isYearly ? "year" : "month";
      const planRows = await this.db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, planId))
        .limit(1);

      if (!planRows.length) {
        return { url: null, error: "Invalid plan" };
      }

      const plan = planRows[0];
      if (plan.interval !== expectedInterval) {
        return { url: null, error: "Plan interval not configured" };
      }

      const priceId = plan.stripePriceId || "";
      if (!priceId) {
        return { url: null, error: "Stripe price is not configured" };
      }

      // Create Stripe checkout session
      const session = await this.stripe.checkout.sessions.create({
        customer_email: user[0].email || undefined,
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
        mode: "subscription",
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: {
          userId,
          planId,
        },
      });

      return { url: session.url };
    } catch (error) {
      console.error("Failed to create checkout session:", error);
      return { url: null, error: "Failed to create checkout session" };
    }
  }

  /**
   * Cancel subscription
   */
  async cancelSubscription(
    userId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.stripe) {
      return { success: false, error: "Stripe not configured" };
    }

    try {
      const subscription = await this.getUserSubscription(userId);

      if (!subscription || !subscription.stripeSubscriptionId) {
        return { success: false, error: "No active subscription found" };
      }

      // Cancel in Stripe
      await this.stripe.subscriptions.cancel(subscription.stripeSubscriptionId);

      // Update database
      await this.db
        .update(userSubscriptions)
        .set({ status: "canceled" })
        .where(eq(userSubscriptions.userId, userId));

      return { success: true };
    } catch (error) {
      console.error("Failed to cancel subscription:", error);
      return { success: false, error: "Failed to cancel subscription" };
    }
  }

  /**
   * Handle Stripe webhook events
   */
  async handleWebhookEvent(
    event: Stripe.Event
  ): Promise<{ success: boolean; error?: string }> {
    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object as Stripe.Checkout.Session;
          await this.handleCheckoutCompleted(session);
          break;
        }
        case "customer.subscription.updated": {
          const subscription = event.data.object as Stripe.Subscription;
          await this.handleSubscriptionUpdated(subscription);
          break;
        }
        case "customer.subscription.deleted": {
          const subscription = event.data.object as Stripe.Subscription;
          await this.handleSubscriptionDeleted(subscription);
          break;
        }
        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      return { success: true };
    } catch (error) {
      console.error("Failed to handle webhook event:", error);
      return { success: false, error: "Failed to process webhook" };
    }
  }

  private async handleCheckoutCompleted(
    session: Stripe.Checkout.Session
  ): Promise<void> {
    if (!this.stripe) {
      console.error("Stripe not configured in webhook handler");
      return;
    }

    const userId = session.metadata?.userId || session.client_reference_id || "";
    let planId = session.metadata?.planId || "";

    // Fetch line items to reliably obtain the price id (webhook payload doesn't include it by default)
    let priceId = "";
    try {
      const items = await this.stripe.checkout.sessions.listLineItems(session.id, {
        limit: 1,
      });
      const first = items.data[0];
      priceId = (first?.price?.id as string) || "";
    } catch (e) {
      console.error("Failed to fetch checkout session line items:", e);
    }

    const stripeSubscriptionId = session.subscription as string;
    const stripeCustomerId = session.customer as string;

    // If planId missing, map from priceId -> planId using D1 config
    if (!planId && priceId) {
      try {
        const mapped = await this.db
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.stripePriceId, priceId))
          .limit(1);
        planId = mapped[0]?.id || "";
      } catch (e) {
        console.error("Failed to map priceId to planId:", e);
      }
    }

    if (!userId || !planId) {
      console.error("Missing userId or planId for checkout completion", {
        sessionId: session.id,
        userId,
        planId,
        priceId,
      });
      return;
    }

    // Create or update subscription in database
    await this.db
      .insert(userSubscriptions)
      .values({
        id: crypto.randomUUID(),
        userId,
        planId,
        priceId: priceId || "unknown",
        status: "active",
        currentPeriodStart: Date.now(),
        currentPeriodEnd: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
        stripeSubscriptionId,
        stripeCustomerId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      .onConflictDoUpdate({
        target: userSubscriptions.userId,
        set: {
          planId,
          status: "active",
          stripeSubscriptionId,
          stripeCustomerId,
          currentPeriodStart: Date.now(),
          currentPeriodEnd: Date.now() + 30 * 24 * 60 * 60 * 1000,
          updatedAt: Date.now(),
        },
      });
  }

  private async handleSubscriptionUpdated(
    subscription: Stripe.Subscription
  ): Promise<void> {
    const stripeSubscriptionId = subscription.id;

    // Find subscription by stripe ID
    const existingSub = await this.db
      .select()
      .from(userSubscriptions)
      .where(eq(userSubscriptions.stripeSubscriptionId, stripeSubscriptionId))
      .limit(1);

    if (!existingSub.length) {
      return;
    }

    // Update subscription status
    // Note: Stripe returns timestamps in seconds, convert to milliseconds
    const periodStart = (
      subscription as unknown as { current_period_start: number }
    ).current_period_start;
    const periodEnd = (
      subscription as unknown as { current_period_end: number }
    ).current_period_end;

    await this.db
      .update(userSubscriptions)
      .set({
        status: subscription.status,
        currentPeriodStart: periodStart * 1000,
        currentPeriodEnd: periodEnd * 1000,
        updatedAt: Date.now(),
      })
      .where(eq(userSubscriptions.stripeSubscriptionId, stripeSubscriptionId));
  }

  private async handleSubscriptionDeleted(
    subscription: Stripe.Subscription
  ): Promise<void> {
    const stripeSubscriptionId = subscription.id;

    // Update subscription status to canceled
    await this.db
      .update(userSubscriptions)
      .set({
        status: "canceled",
        updatedAt: Date.now(),
      })
      .where(eq(userSubscriptions.stripeSubscriptionId, stripeSubscriptionId));
  }
}

/**
 * Create SubscriptionService instance
 */
export function createSubscriptionService(
  d1Binding: D1Database,
  stripeSecretKey?: string
): SubscriptionService {
  return new SubscriptionService(d1Binding, stripeSecretKey);
}
