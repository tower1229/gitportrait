// Stripe platform types - unified definitions
// Merged from stripe.d.ts and stripe-webhook.ts

import type { Stripe } from "stripe";

// ============================================================================
// Stripe Core Type Extensions
// ============================================================================

/**
 * Extended Stripe subscription with additional properties
 */
export type StripeSubscription = Stripe.Subscription & {
  current_period_start: number;
  current_period_end: number;
};

/**
 * Extended Stripe invoice with additional properties
 */
export type StripeInvoice = Stripe.Invoice & {
  subscription?: string | { id: string };
  payment_intent?: string | { id: string };
};

/**
 * Stripe checkout session type alias
 */
export type StripeCheckoutSession = Stripe.Checkout.Session;

/**
 * Stripe webhook event type alias
 */
export type StripeWebhookEvent = Stripe.Event;

// ============================================================================
// Webhook Handler Types
// ============================================================================

/**
 * Webhook event handlers interface for type-safe webhook processing
 */
export interface WebhookHandlers {
  "checkout.session.completed": (
    session: StripeCheckoutSession
  ) => Promise<void>;
  "customer.subscription.updated": (
    subscription: StripeSubscription
  ) => Promise<void>;
  "customer.subscription.deleted": (
    subscription: StripeSubscription
  ) => Promise<void>;
  "invoice.payment_succeeded": (invoice: StripeInvoice) => Promise<void>;
  "invoice.payment_failed": (invoice: StripeInvoice) => Promise<void>;
}

/**
 * Webhook event type union for type checking
 */
export type WebhookEventType = keyof WebhookHandlers;

// ============================================================================
// Note: Global Stripe type extensions are handled through our exported types
// to avoid conflicts with the original Stripe type definitions
// ============================================================================

// ============================================================================
// Utility Types
// ============================================================================

/**
 * Stripe subscription status union type
 */
export type SubscriptionStatus =
  | "incomplete"
  | "incomplete_expired"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "paused";

/**
 * Stripe payment status union type
 */
export type PaymentStatus =
  | "requires_payment_method"
  | "requires_confirmation"
  | "requires_action"
  | "processing"
  | "requires_capture"
  | "canceled"
  | "succeeded";

/**
 * Common Stripe error response structure
 */
export interface StripeErrorResponse {
  error: {
    type: string;
    code?: string;
    message: string;
    param?: string;
  };
}

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Type guard to check if a webhook event is of a specific type
 */
export function isWebhookEventType<T extends WebhookEventType>(
  event: StripeWebhookEvent,
  type: T
): event is StripeWebhookEvent & { type: T } {
  return event.type === type;
}

/**
 * Type guard to check if a Stripe error response
 */
export function isStripeError(response: any): response is StripeErrorResponse {
  return response && typeof response === "object" && "error" in response;
}
