/**
 * Portrait Quota Service
 *
 * Quota Rules:
 * - Free users: no AI portrait generation (Pro-only feature)
 * - Pro users: 30 monthly (resets with subscription period)
 */

import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { userQuotas, userSubscriptions } from "../db/schema";
import type { D1DatabaseLike } from "../../shared/types/platform/bindings";

export interface QuotaCheckResult {
  canGenerate: boolean;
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

export interface QuotaDisplayInfo {
  displayText: string;
  isExhausted: boolean;
  showUpgrade: boolean;
  nextAvailableAt?: number;
}

/** Maximum monthly Pro generations */
export const MONTHLY_QUOTA_MAX = 30;

const NO_LIFETIME_QUOTA = {
  lifetimeRemaining: 0,
  lifetimeUsed: 0,
  lifetimeTotal: 0,
} as const;

export class QuotaService {
  private readonly db: ReturnType<typeof drizzle>;

  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  async checkQuota(userId: string, isPro: boolean): Promise<QuotaCheckResult> {
    if (!isPro) {
      return {
        canGenerate: false,
        quotaType: "none",
        ...NO_LIFETIME_QUOTA,
        monthlyRemaining: 0,
        monthlyUsed: 0,
        monthlyTotal: 0,
        isPro: false,
        error: "AI Portrait is a Pro feature. Upgrade to Pro to unlock!",
      };
    }

    const quota = await this.getOrCreateQuota(userId);
    const subscriptionInfo = await this.getSubscriptionPeriod(userId);

    let monthlyUsed = quota.imageGenMonthlyUsed;
    if (subscriptionInfo && quota.imageGenPeriodStart) {
      if (quota.imageGenPeriodStart < subscriptionInfo.periodStart) {
        monthlyUsed = 0;
        await this.resetMonthlyQuota(userId, subscriptionInfo.periodStart);
      }
    }

    const monthlyRemaining = Math.max(0, MONTHLY_QUOTA_MAX - monthlyUsed);

    if (monthlyRemaining > 0) {
      return {
        canGenerate: true,
        quotaType: "monthly",
        ...NO_LIFETIME_QUOTA,
        monthlyRemaining,
        monthlyUsed,
        monthlyTotal: MONTHLY_QUOTA_MAX,
        isPro: true,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    return {
      canGenerate: false,
      quotaType: "none",
      ...NO_LIFETIME_QUOTA,
      monthlyRemaining: 0,
      monthlyUsed: MONTHLY_QUOTA_MAX,
      monthlyTotal: MONTHLY_QUOTA_MAX,
      isPro: true,
      monthlyResetAt: subscriptionInfo?.periodEnd,
      error: "Monthly quota exceeded",
    };
  }

  async consumeQuota(userId: string, isPro: boolean): Promise<"monthly"> {
    const check = await this.checkQuota(userId, isPro);

    if (!check.canGenerate) {
      throw new Error(check.error || "No quota available");
    }

    const now = Date.now();
    const subscriptionInfo = await this.getSubscriptionPeriod(userId);

    await this.db
      .update(userQuotas)
      .set({
        imageGenMonthlyUsed: MONTHLY_QUOTA_MAX - check.monthlyRemaining + 1,
        imageGenPeriodStart: subscriptionInfo?.periodStart || now,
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
    if (quota.imageGenMonthlyUsed <= 0) {
      return false;
    }

    await this.db
      .update(userQuotas)
      .set({
        imageGenMonthlyUsed: Math.max(0, quota.imageGenMonthlyUsed - 1),
        updatedAt: Date.now(),
      })
      .where(eq(userQuotas.userId, userId));

    return true;
  }

  async getQuotaDisplay(
    userId: string,
    isPro: boolean
  ): Promise<QuotaDisplayInfo> {
    const check = await this.checkQuota(userId, isPro);

    if (!isPro) {
      return {
        displayText: "Upgrade to Pro to unlock AI Portrait",
        isExhausted: true,
        showUpgrade: true,
      };
    }

    if (check.monthlyRemaining > 0) {
      return {
        displayText: `${
          MONTHLY_QUOTA_MAX - check.monthlyRemaining
        }/${MONTHLY_QUOTA_MAX} monthly used`,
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
    imageGenMonthlyUsed: number;
    imageGenPeriodStart: number | null;
  }> {
    const existing = await this.db
      .select({
        imageGenMonthlyUsed: userQuotas.imageGenMonthlyUsed,
        imageGenPeriodStart: userQuotas.imageGenPeriodStart,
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
      updatedAt: Date.now(),
    });

    return {
      imageGenMonthlyUsed: 0,
      imageGenPeriodStart: null,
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

    if (subscription.length === 0) {
      return null;
    }

    const sub = subscription[0];

    if (sub.status !== "active") {
      return null;
    }

    return {
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
    };
  }

  private async resetMonthlyQuota(
    userId: string,
    periodStart: number
  ): Promise<void> {
    await this.db
      .update(userQuotas)
      .set({
        imageGenMonthlyUsed: 0,
        imageGenPeriodStart: periodStart,
        updatedAt: Date.now(),
      })
      .where(eq(userQuotas.userId, userId));

    console.log(
      `[QuotaService] Reset monthly quota for user ${userId}, new period start: ${periodStart}`
    );
  }
}
