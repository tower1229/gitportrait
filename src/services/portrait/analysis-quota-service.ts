/**
 * AI Analysis Quota Service
 *
 * Manages AI analysis quota for GitHub Data Versioning feature.
 *
 * Quota Rules:
 * - Free users: no AI analysis (Pro-only feature)
 * - Pro users: 3 lifetime + 30 monthly (resets with subscription period)
 * - Priority: Consume lifetime quota first, then monthly quota
 */

import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { userQuotas, userSubscriptions } from "../db/schema";
import type { D1DatabaseLike } from "../../shared/types/platform/bindings";

// =================================================================
// Types
// =================================================================

/**
 * Analysis quota check result
 */
export interface AnalysisQuotaCheckResult {
  /** Whether user can analyze (has available quota) */
  canAnalyze: boolean;
  /** Type of quota that will be consumed */
  quotaType: "lifetime" | "monthly" | "none";
  /** Remaining lifetime quota */
  lifetimeRemaining: number;
  /** Used lifetime quota (PRD: AI分析配额优化) */
  lifetimeUsed: number;
  /** Total lifetime quota (PRD: AI分析配额优化) */
  lifetimeTotal: number;
  /** Remaining monthly quota (Pro only) */
  monthlyRemaining: number;
  /** Used monthly quota (Pro only) (PRD: AI分析配额优化) */
  monthlyUsed: number;
  /** Total monthly quota (Pro only) (PRD: AI分析配额优化) */
  monthlyTotal: number;
  /** Whether user is Pro */
  isPro: boolean;
  /** Next monthly quota reset date (Pro only) */
  monthlyResetAt?: number;
  /** Error message if cannot analyze */
  error?: string;
}

/**
 * Analysis quota display info for frontend
 */
export interface AnalysisQuotaDisplayInfo {
  /** Display text for quota status */
  displayText: string;
  /** Whether quota is exhausted */
  isExhausted: boolean;
  /** Whether user should upgrade to Pro */
  showUpgrade: boolean;
  /** Next available date (if exhausted) */
  nextAvailableAt?: number;
}

// =================================================================
// Constants
// =================================================================

/** Maximum lifetime free analysis */
export const ANALYSIS_LIFETIME_QUOTA_MAX = 3;

/** Maximum monthly Pro analysis */
export const ANALYSIS_MONTHLY_QUOTA_MAX = 30;

// =================================================================
// Service Implementation
// =================================================================

/**
 * AI Analysis Quota Service
 *
 * Handles all quota-related operations for AI Analysis feature.
 */
export class AnalysisQuotaService {
  private readonly db: ReturnType<typeof drizzle>;

  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  /**
   * Check if user has available analysis quota
   */
  async checkQuota(
    userId: string,
    isPro: boolean
  ): Promise<AnalysisQuotaCheckResult> {
    if (!isPro) {
      return {
        canAnalyze: false,
        quotaType: "none",
        lifetimeRemaining: 0,
        lifetimeUsed: 0,
        lifetimeTotal: 0,
        monthlyRemaining: 0,
        monthlyUsed: 0,
        monthlyTotal: 0,
        isPro: false,
        error: "AI Analysis is a Pro feature. Upgrade to Pro to unlock!",
      };
    }

    const quota = await this.getOrCreateQuota(userId);

    let subscriptionInfo: { periodStart: number; periodEnd: number } | null =
      null;
    if (isPro) {
      subscriptionInfo = await this.getSubscriptionPeriod(userId);
    }

    // Check if monthly quota needs reset (Pro users)
    let monthlyUsed = quota.aiAnalysisMonthlyUsed;
    if (isPro && subscriptionInfo && quota.aiAnalysisPeriodStart) {
      if (quota.aiAnalysisPeriodStart < subscriptionInfo.periodStart) {
        monthlyUsed = 0;
        await this.resetMonthlyQuota(userId, subscriptionInfo.periodStart);
      }
    }

    const lifetimeUsed = quota.aiAnalysisLifetimeUsed;
    const lifetimeRemaining = Math.max(
      0,
      ANALYSIS_LIFETIME_QUOTA_MAX - lifetimeUsed
    );
    const monthlyRemaining = isPro
      ? Math.max(0, ANALYSIS_MONTHLY_QUOTA_MAX - monthlyUsed)
      : 0;

    // Priority: lifetime quota first, then monthly
    if (lifetimeRemaining > 0) {
      return {
        canAnalyze: true,
        quotaType: "lifetime",
        lifetimeRemaining,
        lifetimeUsed,
        lifetimeTotal: ANALYSIS_LIFETIME_QUOTA_MAX,
        monthlyRemaining,
        monthlyUsed: isPro ? monthlyUsed : 0,
        monthlyTotal: isPro ? ANALYSIS_MONTHLY_QUOTA_MAX : 0,
        isPro,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    if (isPro && monthlyRemaining > 0) {
      return {
        canAnalyze: true,
        quotaType: "monthly",
        lifetimeRemaining: 0,
        lifetimeUsed: ANALYSIS_LIFETIME_QUOTA_MAX,
        lifetimeTotal: ANALYSIS_LIFETIME_QUOTA_MAX,
        monthlyRemaining,
        monthlyUsed,
        monthlyTotal: ANALYSIS_MONTHLY_QUOTA_MAX,
        isPro,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    return {
      canAnalyze: false,
      quotaType: "none",
      lifetimeRemaining: 0,
      lifetimeUsed: ANALYSIS_LIFETIME_QUOTA_MAX,
      lifetimeTotal: ANALYSIS_LIFETIME_QUOTA_MAX,
      monthlyRemaining: 0,
      monthlyUsed: isPro ? ANALYSIS_MONTHLY_QUOTA_MAX : 0,
      monthlyTotal: isPro ? ANALYSIS_MONTHLY_QUOTA_MAX : 0,
      isPro,
      monthlyResetAt: subscriptionInfo?.periodEnd,
      error: isPro
        ? "Monthly analysis quota exceeded"
        : "Free analysis quota exhausted. Upgrade to Pro for more!",
    };
  }

  /**
   * Consume one unit of analysis quota
   */
  async consumeQuota(
    userId: string,
    isPro: boolean
  ): Promise<"lifetime" | "monthly"> {
    const check = await this.checkQuota(userId, isPro);

    if (!check.canAnalyze) {
      throw new Error(check.error || "No analysis quota available");
    }

    const now = Date.now();

    if (check.quotaType === "lifetime") {
      await this.db
        .update(userQuotas)
        .set({
          aiAnalysisLifetimeUsed:
            ANALYSIS_LIFETIME_QUOTA_MAX - check.lifetimeRemaining + 1,
          updatedAt: now,
        })
        .where(eq(userQuotas.userId, userId));

      return "lifetime";
    } else {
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
  }

  /**
   * Get display info for frontend quota display
   */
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

    // Pro user
    if (check.lifetimeRemaining > 0) {
      return {
        displayText: `${
          ANALYSIS_LIFETIME_QUOTA_MAX - check.lifetimeRemaining
        }/${ANALYSIS_LIFETIME_QUOTA_MAX} lifetime used`,
        isExhausted: false,
        showUpgrade: false,
      };
    } else if (check.monthlyRemaining > 0) {
      return {
        displayText: `${
          ANALYSIS_MONTHLY_QUOTA_MAX - check.monthlyRemaining
        }/${ANALYSIS_MONTHLY_QUOTA_MAX} monthly (lifetime exhausted)`,
        isExhausted: false,
        showUpgrade: false,
      };
    } else {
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
  }

  /**
   * Get remaining quota count
   */
  async getRemainingQuota(userId: string, isPro: boolean): Promise<number> {
    const check = await this.checkQuota(userId, isPro);
    return check.lifetimeRemaining + check.monthlyRemaining;
  }

  // =================================================================
  // Private Methods
  // =================================================================

  private async getOrCreateQuota(userId: string): Promise<{
    aiAnalysisLifetimeUsed: number;
    aiAnalysisMonthlyUsed: number;
    aiAnalysisPeriodStart: number | null;
  }> {
    const existing = await this.db
      .select({
        aiAnalysisLifetimeUsed: userQuotas.aiAnalysisLifetimeUsed,
        aiAnalysisMonthlyUsed: userQuotas.aiAnalysisMonthlyUsed,
        aiAnalysisPeriodStart: userQuotas.aiAnalysisPeriodStart,
      })
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    // Create new quota record
    await this.db.insert(userQuotas).values({
      userId,
      imageGenLifetimeUsed: 0,
      imageGenMonthlyUsed: 0,
      aiAnalysisLifetimeUsed: 0,
      aiAnalysisMonthlyUsed: 0,
      updatedAt: Date.now(),
    });

    return {
      aiAnalysisLifetimeUsed: 0,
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
