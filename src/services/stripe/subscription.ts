/**
 * Subscription Service for Hono architecture
 */

import { DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { userSubscriptions, subscriptionPlans, users } from "../db/schema";
import Stripe from "stripe";
import { createStripeClient, getStripePriceId } from "./client";

// Types
export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string | null;
  price: number;
  interval: string;
  features: string[];
  stripePriceId: string | null;
  isActive: boolean;
}

export interface UserSubscription {
  id: string;
  userId: string;
  planId: string;
  status: string;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
}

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
        id: plan.id,
        name: plan.name,
        description: plan.description,
        price: plan.price,
        interval: plan.interval,
        features: plan.features ? JSON.parse(plan.features) : [],
        stripePriceId: plan.stripePriceId,
        isActive: plan.isActive,
      }));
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

      const sub = subscription[0];
      return {
        id: sub.id,
        userId: sub.userId,
        planId: sub.planId,
        status: sub.status,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        stripeSubscriptionId: sub.stripeSubscriptionId,
        stripeCustomerId: sub.stripeCustomerId,
      };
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
      // Get user
      const user = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user.length) {
        return { url: null, error: "User not found" };
      }

      // Get price ID
      const priceId = getStripePriceId(planId, isYearly);
      if (!priceId) {
        return { url: null, error: "Invalid plan" };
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
    const userId = session.metadata?.userId;
    const planId = session.metadata?.planId;

    if (!userId || !planId) {
      console.error("Missing userId or planId in checkout session metadata");
      return;
    }

    const stripeSubscriptionId = session.subscription as string;
    const stripeCustomerId = session.customer as string;

    // Create or update subscription in database
    await this.db
      .insert(userSubscriptions)
      .values({
        id: crypto.randomUUID(),
        userId,
        planId,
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
    await this.db
      .update(userSubscriptions)
      .set({
        status: subscription.status,
        currentPeriodStart: subscription.current_period_start * 1000,
        currentPeriodEnd: subscription.current_period_end * 1000,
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
