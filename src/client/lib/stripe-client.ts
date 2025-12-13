/**
 * Stripe Client Utilities
 *
 * Client-side utilities for Stripe checkout and billing portal.
 * Uses Stripe Checkout Session redirect flow (no client-side SDK needed).
 */

import { apiPost } from "./api-client";

export interface CheckoutSessionParams {
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  interval?: "month" | "year";
}

export interface CheckoutSessionResponse {
  url: string;
  sessionId: string;
}

export interface PortalSessionResponse {
  url: string;
}

/**
 * Create a Stripe checkout session and redirect to payment page
 */
export async function createCheckoutSession({
  priceId,
  successUrl,
  cancelUrl,
  interval,
}: CheckoutSessionParams): Promise<void> {
  try {
    const session = await apiPost<CheckoutSessionResponse>(
      "/api/stripe/create-checkout",
      {
        priceId,
        successUrl: window.location.origin + successUrl,
        cancelUrl: window.location.origin + cancelUrl,
        interval,
      }
    );

    // Stripe Checkout: redirect using the session URL
    if (session.url) {
      window.location.href = session.url;
    } else {
      throw new Error("No checkout URL returned from server");
    }
  } catch (error) {
    console.error("Checkout error:", error);
    throw error;
  }
}

/**
 * Redirect to Stripe billing portal for subscription management
 */
export async function redirectToBillingPortal(
  returnUrl: string = "/dashboard"
): Promise<void> {
  try {
    const { url } = await apiPost<PortalSessionResponse>(
      "/api/stripe/create-portal-session",
      {
        returnUrl: window.location.origin + returnUrl,
      }
    );

    if (!url) {
      throw new Error("Failed to create billing portal session");
    }

    window.location.href = url;
  } catch (error) {
    console.error("Billing portal error:", error);
    throw error;
  }
}
