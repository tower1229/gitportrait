/**
 * Portrait Quota Service
 *
 * Manages image generation quota for AI Portrait Draw feature (PRD-06).
 *
 * Quota Rules:
 * - Free users: no AI portrait generation (Pro-only feature)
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
 * Quota check result
 */
export interface QuotaCheckResult {
  /** Whether user can generate (has available quota) */
  canGenerate: boolean;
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
  /** Error message if cannot generate */
  error?: string;
}

/**
 * Quota display info for frontend
 */
export interface QuotaDisplayInfo {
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

/** Maximum lifetime free generations */
export const LIFETIME_QUOTA_MAX = 3;

/** Maximum monthly Pro generations */
export const MONTHLY_QUOTA_MAX = 30;

// =================================================================
// Service Implementation
// =================================================================

/**
 * Portrait Quota Service
 *
 * Handles all quota-related operations for AI Portrait Draw.
 *
 * 类型设计说明：
 * - 构造函数接受 D1DatabaseLike 类型以避免类型冲突
 * - 实际运行时类型为 Cloudflare Workers 的 D1Database
 * - 参见 src/shared/types/platform/bindings.ts 获取类型桥接说明
 *
 * @see {@link ../../shared/types/platform/bindings.ts} 类型桥接定义
 *
 * @example
 * ```typescript
 * const quotaService = new QuotaService(c.env.DB);
 * const check = await quotaService.checkQuota(userId, isPro);
 * if (check.canGenerate) {
 *   await quotaService.consumeQuota(userId, isPro);
 * }
 * ```
 */
export class QuotaService {
  private readonly db: ReturnType<typeof drizzle>;

  /**
   * Create a new QuotaService instance
   *
   * @param d1 - D1 数据库实例（运行时类型为 D1Database）
   */
  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  /**
   * Check if user has available quota
   *
   * @param userId - User ID
   * @param isPro - Whether user has Pro subscription
   * @returns Quota check result
   */
  async checkQuota(userId: string, isPro: boolean): Promise<QuotaCheckResult> {
    if (!isPro) {
      return {
        canGenerate: false,
        quotaType: "none",
        lifetimeRemaining: 0,
        lifetimeUsed: 0,
        lifetimeTotal: 0,
        monthlyRemaining: 0,
        monthlyUsed: 0,
        monthlyTotal: 0,
        isPro: false,
        error: "AI Portrait is a Pro feature. Upgrade to Pro to unlock!",
      };
    }

    // Get or create quota record
    const quota = await this.getOrCreateQuota(userId);

    // Get subscription info for Pro users
    let subscriptionInfo: { periodStart: number; periodEnd: number } | null =
      null;
    if (isPro) {
      subscriptionInfo = await this.getSubscriptionPeriod(userId);
    }

    // Check if monthly quota needs reset (Pro users)
    let monthlyUsed = quota.imageGenMonthlyUsed;
    if (isPro && subscriptionInfo && quota.imageGenPeriodStart) {
      // If period start in DB is before current subscription period, reset monthly quota
      if (quota.imageGenPeriodStart < subscriptionInfo.periodStart) {
        monthlyUsed = 0;
        // Update DB with new period
        await this.resetMonthlyQuota(userId, subscriptionInfo.periodStart);
      }
    }

    const lifetimeUsed = quota.imageGenLifetimeUsed;
    const lifetimeRemaining = Math.max(0, LIFETIME_QUOTA_MAX - lifetimeUsed);
    const monthlyRemaining = isPro
      ? Math.max(0, MONTHLY_QUOTA_MAX - monthlyUsed)
      : 0;

    // Determine if user can generate
    // Priority: lifetime quota first, then monthly
    if (lifetimeRemaining > 0) {
      return {
        canGenerate: true,
        quotaType: "lifetime",
        lifetimeRemaining,
        lifetimeUsed,
        lifetimeTotal: LIFETIME_QUOTA_MAX,
        monthlyRemaining,
        monthlyUsed: isPro ? monthlyUsed : 0,
        monthlyTotal: isPro ? MONTHLY_QUOTA_MAX : 0,
        isPro,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    if (isPro && monthlyRemaining > 0) {
      return {
        canGenerate: true,
        quotaType: "monthly",
        lifetimeRemaining: 0,
        lifetimeUsed: LIFETIME_QUOTA_MAX,
        lifetimeTotal: LIFETIME_QUOTA_MAX,
        monthlyRemaining,
        monthlyUsed,
        monthlyTotal: MONTHLY_QUOTA_MAX,
        isPro,
        monthlyResetAt: subscriptionInfo?.periodEnd,
      };
    }

    // Cannot generate
    return {
      canGenerate: false,
      lifetimeUsed: LIFETIME_QUOTA_MAX,
      lifetimeTotal: LIFETIME_QUOTA_MAX,
      monthlyUsed: isPro ? MONTHLY_QUOTA_MAX : 0,
      monthlyTotal: isPro ? MONTHLY_QUOTA_MAX : 0,
      quotaType: "none",
      lifetimeRemaining: 0,
      monthlyRemaining: 0,
      isPro,
      monthlyResetAt: subscriptionInfo?.periodEnd,
      error: isPro
        ? "Monthly quota exceeded"
        : "Free quota exhausted. Upgrade to Pro for more!",
    };
  }

  /**
   * Consume one unit of quota
   *
   * @param userId - User ID
   * @param isPro - Whether user has Pro subscription
   * @returns The type of quota consumed
   * @throws Error if no quota available
   */
  async consumeQuota(
    userId: string,
    isPro: boolean
  ): Promise<"lifetime" | "monthly"> {
    const check = await this.checkQuota(userId, isPro);

    if (!check.canGenerate) {
      throw new Error(check.error || "No quota available");
    }

    const now = Date.now();

    if (check.quotaType === "lifetime") {
      // Consume lifetime quota
      await this.db
        .update(userQuotas)
        .set({
          imageGenLifetimeUsed:
            check.lifetimeRemaining === LIFETIME_QUOTA_MAX
              ? 1
              : LIFETIME_QUOTA_MAX - check.lifetimeRemaining + 1,
          updatedAt: now,
        })
        .where(eq(userQuotas.userId, userId));

      return "lifetime";
    } else {
      // Consume monthly quota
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
  }

  /**
   * Get display info for frontend quota display
   *
   * @param userId - User ID
   * @param isPro - Whether user has Pro subscription
   * @returns Display information for quota
   */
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

    // Pro user
    if (check.lifetimeRemaining > 0) {
      return {
        displayText: `${
          LIFETIME_QUOTA_MAX - check.lifetimeRemaining
        }/${LIFETIME_QUOTA_MAX} free`,
        isExhausted: false,
        showUpgrade: false,
      };
    } else if (check.monthlyRemaining > 0) {
      return {
        displayText: `${
          MONTHLY_QUOTA_MAX - check.monthlyRemaining
        }/${MONTHLY_QUOTA_MAX} monthly (free exhausted)`,
        isExhausted: false,
        showUpgrade: false,
      };
    } else {
      // Format reset date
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
   * Get remaining quota count (for API response)
   */
  async getRemainingQuota(userId: string, isPro: boolean): Promise<number> {
    const check = await this.checkQuota(userId, isPro);
    return check.lifetimeRemaining + check.monthlyRemaining;
  }

  // =================================================================
  // Private Methods
  // =================================================================

  /**
   * Get or create quota record for user
   */
  private async getOrCreateQuota(userId: string): Promise<{
    imageGenLifetimeUsed: number;
    imageGenMonthlyUsed: number;
    imageGenPeriodStart: number | null;
  }> {
    const existing = await this.db
      .select({
        imageGenLifetimeUsed: userQuotas.imageGenLifetimeUsed,
        imageGenMonthlyUsed: userQuotas.imageGenMonthlyUsed,
        imageGenPeriodStart: userQuotas.imageGenPeriodStart,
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
      updatedAt: Date.now(),
    });

    return {
      imageGenLifetimeUsed: 0,
      imageGenMonthlyUsed: 0,
      imageGenPeriodStart: null,
    };
  }

  /**
   * Get subscription period for Pro user
   */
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

    // Only return if subscription is active
    if (sub.status !== "active") {
      return null;
    }

    return {
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
    };
  }

  /**
   * Reset monthly quota for new subscription period
   */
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
