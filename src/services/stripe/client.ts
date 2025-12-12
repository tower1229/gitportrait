/**
 * Stripe Client for Hono architecture
 */

import Stripe from "stripe";

/**
 * Create Stripe client
 */
export function createStripeClient(secretKey: string): Stripe {
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }

  return new Stripe(secretKey, {
    apiVersion: "2025-11-17.clover",
    typescript: true,
    appInfo: {
      name: "GitPortrait",
      version: "2.0.0",
      url: "https://gitportrait.refined-x.workers.dev",
    },
    httpClient: Stripe.createFetchHttpClient(),
    timeout: 30000,
    maxNetworkRetries: 2,
  });
}

/**
 * Get Stripe price ID helper
 */
export function getStripePriceId(
  planId: string,
  isYearly: boolean = false
): string {
  const priceIds: Record<string, string> = {
    pro: isYearly ? "price_yearly_pro" : "price_monthly_pro",
    premium: isYearly ? "price_yearly_premium" : "price_monthly_premium",
  };

  const priceId = priceIds[planId];
  if (!priceId) {
    console.warn(`Price ID not found for plan: ${planId}`);
  }
  return priceId || "";
}
