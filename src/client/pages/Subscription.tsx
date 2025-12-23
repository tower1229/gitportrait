import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import toast from "react-hot-toast";

import { useAuth } from "@/hooks/use-auth";
import { useSubscription } from "@/hooks/use-subscription";
import { useSubscriptionPlans } from "@/hooks/use-subscription-plans";
import {
  redirectToBillingPortal,
  redirectToSubscriptionCheckout,
} from "@/lib/stripe-client";
import { normalizePlanId } from "@/constants/subscription";

export function Subscription() {
  const { t } = useTranslation();
  const { isAuthenticated, signIn } = useAuth();
  const { isPro, isPremium } = useSubscription();
  const { plans } = useSubscriptionPlans();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [billingInterval, setBillingInterval] = useState<"month" | "year">(
    "month"
  );

  const isPaid = isPro || isPremium;

  // Prioritize plans with stripePriceId (valid Stripe plans)
  const proMonthly = plans
    .filter((p) => normalizePlanId(p.id) === "pro" && p.interval === "month")
    .sort((a, b) => {
      // Plans with stripePriceId come first
      if (a.stripePriceId && !b.stripePriceId) return -1;
      if (!a.stripePriceId && b.stripePriceId) return 1;
      return 0;
    })[0];

  const proYearly = plans
    .filter((p) => normalizePlanId(p.id) === "pro" && p.interval === "year")
    .sort((a, b) => {
      // Plans with stripePriceId come first
      if (a.stripePriceId && !b.stripePriceId) return -1;
      if (!a.stripePriceId && b.stripePriceId) return 1;
      return 0;
    })[0];

  const displayedProPlan = billingInterval === "year" ? proYearly : proMonthly;
  const displayedProPrice = displayedProPlan?.price ?? (billingInterval === "year" ? 3600 : 900);

  const formattedProPrice = (displayedProPrice / 100).toFixed(0);

  const handleUpgrade = async () => {
    if (!isAuthenticated) {
      toast.error(t("auth.signInRequired"));
      signIn();
      return;
    }

    if (isPaid) {
      toast(t("subscription.alreadySubscribed"));
      return;
    }

    try {
      setIsSubmitting(true);
      await redirectToSubscriptionCheckout({
        planId: "pro",
        isYearly: billingInterval === "year",
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : t("errors.serverError");
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManage = async () => {
    if (!isAuthenticated) {
      toast.error(t("auth.signInRequired"));
      signIn();
      return;
    }

    try {
      setIsSubmitting(true);
      await redirectToBillingPortal("/setting");
    } catch (e) {
      const message = e instanceof Error ? e.message : t("errors.serverError");
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold mb-4">Choose Your Plan</h1>
        <p className="text-base-content/70 max-w-2xl mx-auto">
          Unlock premium features to create more stunning GitHub profile cards.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
        {/* Free Plan */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title text-2xl">Free</h2>
            <p className="text-4xl font-bold mt-4">$0<span className="text-base font-normal text-base-content/70">/month</span></p>

            <ul className="mt-6 space-y-3">
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>3 Card Templates</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>Basic GitHub Stats</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>PNG Export</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>AI Analysis (3 lifetime)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>AI Portrait (3 lifetime)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-base-content/40">×</span>
                <span className="text-base-content/40">Manual Data Refresh</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-base-content/40">×</span>
                <span className="text-base-content/40">Priority Support</span>
              </li>
            </ul>

            <div className="card-actions justify-center mt-8">
              <Link to="/git-card" className="btn btn-outline btn-block">
                {isPaid ? t("subscription.included") : t("subscription.currentPlan")}
              </Link>
            </div>
          </div>
        </div>

        {/* Pro Plan */}
        <div className="card bg-primary text-primary-content border-2 border-primary">
          <div className="card-body">
            <div className="flex justify-between items-center">
              <h2 className="card-title text-2xl">Pro</h2>
              <span className="badge badge-secondary">Popular</span>
            </div>
            <p className="text-4xl font-bold mt-4">
              ${formattedProPrice}
              <span className="text-base font-normal opacity-70">
                /{billingInterval}
              </span>
            </p>

            <div className="mt-4 flex justify-center">
              <div className="join">
                <button
                  className={`btn btn-sm join-item ${billingInterval === "month" ? "btn-secondary" : "btn-ghost"}`}
                  onClick={() => setBillingInterval("month")}
                  disabled={isSubmitting}
                >
                  Monthly
                </button>
                <button
                  className={`btn btn-sm join-item ${billingInterval === "year" ? "btn-secondary" : "btn-ghost"}`}
                  onClick={() => setBillingInterval("year")}
                  disabled={isSubmitting}
                >
                  Yearly
                </button>
              </div>
            </div>

            <ul className="mt-6 space-y-3">
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>All Card Templates</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Advanced GitHub Analytics</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>PNG & SVG Export</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>AI Analysis (3 + 30/month)</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>AI Portrait (3 + 30/month)</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Manual Data Refresh (1/day)</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Priority Support</span>
              </li>
            </ul>

            <div className="card-actions justify-center mt-8">
              {isPaid ? (
                <button
                  className="btn btn-secondary btn-block"
                  onClick={handleManage}
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t("subscription.redirecting")
                    : t("cta.manageSubscription")}
                </button>
              ) : (
                <button
                  className="btn btn-secondary btn-block"
                  onClick={handleUpgrade}
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t("subscription.redirecting")
                    : t("subscription.upgradeNow")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* FAQ Section */}
      <div className="mt-16 max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-center mb-8">Frequently Asked Questions</h2>

        <div className="space-y-4">
          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" defaultChecked />
            <div className="collapse-title font-medium">
              Can I cancel anytime?
            </div>
            <div className="collapse-content">
              <p>Yes, you can cancel your subscription at any time. Your Pro features will remain active until the end of your billing period.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              What payment methods do you accept?
            </div>
            <div className="collapse-content">
              <p>We accept all major credit cards through Stripe, including Visa, Mastercard, and American Express.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              Is there a refund policy?
            </div>
            <div className="collapse-content">
              <p>Yes, we offer a 7-day money-back guarantee. If you're not satisfied, contact us for a full refund.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              What happens to my credits when my Pro subscription ends?
            </div>
            <div className="collapse-content">
              <p>Your lifetime credits remain forever. Monthly credits expire at the end of each billing period and do not carry over.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              Can I accumulate unused monthly credits?
            </div>
            <div className="collapse-content">
              <p>No, monthly credits reset at the start of each billing cycle. Unused credits do not accumulate to the next month.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
