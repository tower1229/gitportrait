/**
 * AI Analysis Quota Service
 *
 * Quota Rules:
 * - Free users: no AI analysis (Pro-only feature)
 * - Pro users: 30 monthly (resets with subscription period)
 */

import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { userQuotas, userSubscriptions } from "../db/schema";
import type { D1DatabaseLike } from "../../shared/types/platform/bindings";

export interface AnalysisQuotaCheckResult {
  canAnalyze: boolean;
  quotaType: "monthly" | "none";
  lifetimeRemaining: number;
  lifetimeUsed: number;
  lifetimeTotal: number;
  monthlyRemaining: number;
  monthlyUsed: number;
  monthlyTotal: number;
  isPro: boolean;
  monthlyResetAt?: number;
  error?: string;
}

export interface AnalysisQuotaDisplayInfo {
  displayText: string;
  isExhausted: boolean;
  showUpgrade: boolean;
  nextAvailableAt?: number;
}

/** Maximum monthly Pro analysis */
export const ANALYSIS_MONTHLY_QUOTA_MAX = 30;

const NO_LIFETIME_QUOTA = {
  lifetimeRemaining: 0,
  lifetimeUsed: 0,
  lifetimeTotal: 0,
} as const;

export class AnalysisQuotaService {
  private readonly db: ReturnType<typeof drizzle>;

  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  async checkQuota(
    userId: string,
    isPro: boolean
  ): Promise<AnalysisQuotaCheckResult> {
    if (!isPro) {
      return {
        canAnalyze: false,
        quotaType: "none",
        ...NO_LIFETIME_QUOTA,
        monthlyRemaining: 0,
        monthlyUsed: 0,
        monthlyTotal: 0,
        isPro: false,
        error: "AI Analysis is a Pro feature. Upgrade to Pro to unlock!",
      };
    }

    const quota = await this.getOrCreateQuota(userId);
    const subscriptionInfo = await this.getSubscriptionPeriod(userId);

    let monthlyUsed = quota.aiAnalysisMonthlyUsed;
    if (subscriptionInfo && quota.aiAnalysisPeriodStart) {
      if (quota.aiAnalysisPeriodStart < subscriptionInfo.periodStart) {
        monthlyUsed = 0;
        await this.resetMonthlyQuota(userId, subscriptionInfo.periodStart);
      }
    }

    const monthlyRemaining = Math.max(
      0,
      ANALYSIS_MONTHLY_QUOTA_MAX - monthlyUsed
    );

    if (monthlyRemaining > 0) {
      return {
        canAnalyze: true,
        quotaType: "monthly",
        ...NO_LIFETIME_QUOTA,
        monthlyRemaining,
        monthlyUsed,
        monthlyTotal: ANALYSIS_MONTHLY_QUOTA_MAX,
        isPro: true,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    return {
      canAnalyze: false,
      quotaType: "none",
      ...NO_LIFETIME_QUOTA,
      monthlyRemaining: 0,
      monthlyUsed: ANALYSIS_MONTHLY_QUOTA_MAX,
      monthlyTotal: ANALYSIS_MONTHLY_QUOTA_MAX,
      isPro: true,
      monthlyResetAt: subscriptionInfo?.periodEnd,
      error: "Monthly analysis quota exceeded",
    };
  }

  async consumeQuota(userId: string, isPro: boolean): Promise<"monthly"> {
    const check = await this.checkQuota(userId, isPro);

    if (!check.canAnalyze) {
      throw new Error(check.error || "No analysis quota available");
    }

    const now = Date.now();
    const subscriptionInfo = await this.getSubscriptionPeriod(userId);

    await this.db
      .update(userQuotas)
      .set({
        aiAnalysisMonthlyUsed:
          ANALYSIS_MONTHLY_QUOTA_MAX - check.monthlyRemaining + 1,
        aiAnalysisPeriodStart: subscriptionInfo?.periodStart || now,
        updatedAt: now,
      })
      .where(eq(userQuotas.userId, userId));

    return "monthly";
  }

  async refundQuota(userId: string, isPro: boolean): Promise<boolean> {
    if (!isPro) {
      return false;
    }

    const quota = await this.getOrCreateQuota(userId);
    if (quota.aiAnalysisMonthlyUsed <= 0) {
      return false;
    }

    await this.db
      .update(userQuotas)
      .set({
        aiAnalysisMonthlyUsed: Math.max(0, quota.aiAnalysisMonthlyUsed - 1),
        updatedAt: Date.now(),
      })
      .where(eq(userQuotas.userId, userId));

    return true;
  }

  async getQuotaDisplay(
    userId: string,
    isPro: boolean
  ): Promise<AnalysisQuotaDisplayInfo> {
    const check = await this.checkQuota(userId, isPro);

    if (!isPro) {
      return {
        displayText: "Upgrade to Pro to unlock AI Analysis",
        isExhausted: true,
        showUpgrade: true,
      };
    }

    if (check.monthlyRemaining > 0) {
      return {
        displayText: `${
          ANALYSIS_MONTHLY_QUOTA_MAX - check.monthlyRemaining
        }/${ANALYSIS_MONTHLY_QUOTA_MAX} monthly used`,
        isExhausted: false,
        showUpgrade: false,
      };
    }

    const resetDate = check.monthlyResetAt
      ? new Date(check.monthlyResetAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })
      : "next period";

    return {
      displayText: `Monthly quota exceeded. Resets on ${resetDate}`,
      isExhausted: true,
      showUpgrade: false,
      nextAvailableAt: check.monthlyResetAt,
    };
  }

  async getRemainingQuota(userId: string, isPro: boolean): Promise<number> {
    const check = await this.checkQuota(userId, isPro);
    return check.monthlyRemaining;
  }

  private async getOrCreateQuota(userId: string): Promise<{
    aiAnalysisMonthlyUsed: number;
    aiAnalysisPeriodStart: number | null;
  }> {
    const existing = await this.db
      .select({
        aiAnalysisMonthlyUsed: userQuotas.aiAnalysisMonthlyUsed,
        aiAnalysisPeriodStart: userQuotas.aiAnalysisPeriodStart,
      })
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    await this.db.insert(userQuotas).values({
      userId,
      imageGenLifetimeUsed: 0,
      imageGenMonthlyUsed: 0,
      aiAnalysisLifetimeUsed: 0,
      aiAnalysisMonthlyUsed: 0,
      updatedAt: Date.now(),
    });

    return {
      aiAnalysisMonthlyUsed: 0,
      aiAnalysisPeriodStart: null,
    };
  }

  private async getSubscriptionPeriod(
    userId: string
  ): Promise<{ periodStart: number; periodEnd: number } | null> {
    const subscription = await this.db
      .select({
        currentPeriodStart: userSubscriptions.currentPeriodStart,
        currentPeriodEnd: userSubscriptions.currentPeriodEnd,
        status: userSubscriptions.status,
      })
      .from(userSubscriptions)
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    if (subscription.length === 0 || subscription[0].status !== "active") {
      return null;
    }

    return {
      periodStart: subscription[0].currentPeriodStart,
      periodEnd: subscription[0].currentPeriodEnd,
    };
  }

  private async resetMonthlyQuota(
    userId: string,
    periodStart: number
  ): Promise<void> {
    await this.db
      .update(userQuotas)
      .set({
        aiAnalysisMonthlyUsed: 0,
        aiAnalysisPeriodStart: periodStart,
        updatedAt: Date.now(),
      })
      .where(eq(userQuotas.userId, userId));

    console.log(
      `[AnalysisQuotaService] Reset monthly quota for user ${userId}`
    );
  }
}
