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
import { PageHeader } from "../components/admin/PageHeader";

export function Subscription() {
  const { t } = useTranslation();
  const { isAuthenticated, signIn, user } = useAuth();
  const { isPro, isPremium } = useSubscription();
  const { plans } = useSubscriptionPlans();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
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

    // Show payment not ready modal instead of redirecting to Stripe
    setShowPaymentModal(true);
  };

  const handleCopyEmailTemplate = async () => {
    const userId = user?.id || "";
    const template = t("subscription.paymentNotReady.emailTemplate").replace(
      "{{userId}}",
      userId
    );

    try {
      await navigator.clipboard.writeText(template);
      toast.success(t("subscription.paymentNotReady.templateCopied"));
    } catch (err) {
      toast.error(t("errors.serverError"));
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
    <div data-theme="admin" className="min-h-screen bg-base-100 font-sans">
      <div className="max-w-5xl mx-auto px-4 pt-24 pb-20">
        <PageHeader 
          title={t("subscription.pageTitle")} 
          subtitle={t("subscription.pageDescription")}
          align="center"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto mt-12">
          {/* Free Plan */}
          <div className="bg-base-200/50 rounded-2xl p-8 border border-base-content/10 flex flex-col">
            <div>
              <h2 className="text-xl font-medium">{t("subscription.freePlan")}</h2>
              <p className="text-4xl font-bold mt-4 font-serif" style={{ fontFamily: "var(--font-display)" }}>
                $0<span className="text-base font-normal text-base-content/70 font-sans ml-1">{t("subscription.perMonth")}</span>
              </p>
            </div>

            <ul className="mt-8 space-y-6 flex-grow">
              {/* Core Features */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 text-base-content/80">{t("subscription.groups.coreFeatures")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.allCardTemplates")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.highQualityPngExport")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.multiDimensionScoring")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.leaderboardRanking")}</span>
                  </li>
                </ul>
              </li>

              {/* AI Features — Pro only on Free tier */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 text-base-content/80">{t("subscription.groups.aiFeatures")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span className="text-base-content/40">×</span>
                    <span className="text-base-content/40">{t("subscription.features.aiAnalysisProOnly")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-base-content/40">×</span>
                    <span className="text-base-content/40">{t("subscription.features.aiPortraitProOnly")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-base-content/40">×</span>
                    <span className="text-base-content/40">{t("subscription.features.dynamicCoverProOnly")}</span>
                  </li>
                </ul>
              </li>

              {/* Share & Management */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 text-base-content/80">{t("subscription.groups.shareManagement")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.shareLinkGeneration")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.autoDataRefresh")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-success">✓</span>
                    <span>{t("subscription.features.mySpace")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-base-content/40">×</span>
                    <span className="text-base-content/40">{t("subscription.features.manualDataRefresh")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="text-base-content/40">×</span>
                    <span className="text-base-content/40">{t("subscription.features.shareLinkAutoRenewal")}</span>
                  </li>
                </ul>
              </li>
            </ul>

            <div className="mt-8 pt-6 border-t border-base-content/10">
              <Link to="/git-card" className="btn btn-outline btn-block rounded-xl">
                {isPaid ? t("subscription.included") : t("subscription.currentPlan")}
              </Link>
            </div>
          </div>

          {/* Pro Plan */}
          <div className="bg-primary/5 rounded-2xl p-8 border border-primary/30 relative flex flex-col shadow-lg shadow-primary/5">
            <div className="absolute top-0 right-8 -translate-y-1/2">
              <span className="bg-primary text-primary-content text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                {t("subscription.popular")}
              </span>
            </div>
            
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-medium text-primary">{t("subscription.proPlan")}</h2>
            </div>
            <p className="text-4xl font-bold mt-4 font-serif text-primary" style={{ fontFamily: "var(--font-display)" }}>
              ${formattedProPrice}
              <span className="text-base font-normal opacity-70 font-sans ml-1">
                /{billingInterval === "month" ? t("subscription.monthly").toLowerCase() : t("subscription.yearly").toLowerCase()}
              </span>
            </p>

            <div className="mt-6 flex justify-start">
              <div className="bg-base-200/50 p-1 rounded-lg inline-flex">
                <button
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${billingInterval === "month" ? "bg-base-100 shadow-sm" : "text-base-content/60 hover:text-base-content"}`}
                  onClick={() => setBillingInterval("month")}
                  disabled={isSubmitting}
                >
                  {t("subscription.monthly")}
                </button>
                <button
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${billingInterval === "year" ? "bg-base-100 shadow-sm" : "text-base-content/60 hover:text-base-content"}`}
                  onClick={() => setBillingInterval("year")}
                  disabled={isSubmitting}
                >
                  {t("subscription.yearly")}
                </button>
              </div>
            </div>

            <ul className="mt-8 space-y-6 flex-grow">
              {/* Core Features */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 opacity-80">{t("subscription.groups.coreFeatures")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.allCardTemplates")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.highQualityPngExport")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.multiDimensionScoring")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.leaderboardRanking")}</span>
                  </li>
                </ul>
              </li>

              {/* AI Features */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 opacity-80">{t("subscription.groups.aiFeatures")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.aiAnalysisPro")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.aiPortraitPro")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.dynamicCoverProOnly")}</span>
                  </li>
                </ul>
              </li>

              {/* Share & Management */}
              <li className="list-none">
                <h3 className="text-sm font-semibold mt-4 mb-2 opacity-80">{t("subscription.groups.shareManagement")}</h3>
                <ul className="space-y-2">
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.shareLinkGeneration")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.autoDataRefresh")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.mySpace")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.manualDataRefreshPro")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span>✓</span>
                    <span>{t("subscription.features.shareLinkAutoRenewalPro")}</span>
                  </li>
                </ul>
              </li>
            </ul>

            <div className="mt-8 pt-6 border-t border-primary/20">
              {isPaid ? (
                <button
                  className="btn btn-primary btn-block rounded-xl"
                  onClick={handleManage}
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t("subscription.redirecting")
                    : t("cta.manageSubscription")}
                </button>
              ) : (
                <button
                  className="btn btn-primary btn-block rounded-xl"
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

      {/* FAQ Section */}
      <div className="mt-16 max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-center mb-8">{t("subscription.faq.title")}</h2>

        <div className="space-y-4">
          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" defaultChecked />
            <div className="collapse-title font-medium">
              {t("subscription.faq.cancelAnytime.question")}
            </div>
            <div className="collapse-content">
              <p>{t("subscription.faq.cancelAnytime.answer")}</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              {t("subscription.faq.paymentMethods.question")}
            </div>
            <div className="collapse-content">
              <p>{t("subscription.faq.paymentMethods.answer")}</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              {t("subscription.faq.refundPolicy.question")}
            </div>
            <div className="collapse-content">
              <p>{t("subscription.faq.refundPolicy.answer")}</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              {t("subscription.faq.creditsAfterSubscription.question")}
            </div>
            <div className="collapse-content">
              <p>{t("subscription.faq.creditsAfterSubscription.answer")}</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              {t("subscription.faq.accumulateCredits.question")}
            </div>
            <div className="collapse-content">
              <p>{t("subscription.faq.accumulateCredits.answer")}</p>
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Payment Not Ready Modal */}
      <dialog
        className={`modal ${showPaymentModal ? "modal-open" : ""}`}
        onClick={() => setShowPaymentModal(false)}
      >
        <div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <h3 className="font-bold text-lg mb-4">
            {t("subscription.paymentNotReady.title")}
          </h3>
          <div className="space-y-4">
            <p className="text-base-content/80">
              {t("subscription.paymentNotReady.apology")}
            </p>
            <p className="text-base-content/80">
              {t("subscription.paymentNotReady.message")}
            </p>
            <div className="bg-base-200 p-4 rounded-lg">
              <p className="text-sm font-semibold mb-2">
                {t("subscription.paymentNotReady.email")}
              </p>
              <div className="bg-base-100 p-3 rounded border border-base-300">
                <pre className="text-xs whitespace-pre-wrap font-mono">
                  {t("subscription.paymentNotReady.emailTemplate").replace(
                    "{{userId}}",
                    user?.id || "[Your User ID]"
                  )}
                </pre>
              </div>
              <button
                className="btn btn-primary btn-sm mt-3 w-full"
                onClick={handleCopyEmailTemplate}
              >
                {t("subscription.paymentNotReady.copyTemplate")}
              </button>
            </div>
          </div>
          <div className="modal-action">
            <button
              className="btn"
              onClick={() => setShowPaymentModal(false)}
            >
              {t("subscription.paymentNotReady.close")}
            </button>
          </div>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button onClick={() => setShowPaymentModal(false)}>close</button>
        </form>
      </dialog>
    </div>
  );
}
