/**
 * Settings API Routes
 *
 * PRD-02: User Settings endpoints for privacy, display preferences, and locale.
 * PRD: GitHub数据版本管理与配额体系 - Data version and quota endpoints
 */

import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq, sql } from "drizzle-orm";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { userSettings, contributeDatas } from "../../services/db/schema";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { normalizePlanId } from "../../shared/constants/subscription";
import { DataVersionService } from "../../services/data-version-service";
import { AnalysisQuotaService } from "../../services/portrait/analysis-quota-service";
import { QuotaService } from "../../services/portrait/quota-service";

const settings = new Hono<{ Bindings: Bindings }>();

// Valid locale values
const VALID_LOCALES = ["en", "zh"] as const;
type ValidLocale = (typeof VALID_LOCALES)[number];

function isValidLocale(locale: string): locale is ValidLocale {
  return VALID_LOCALES.includes(locale as ValidLocale);
}

// Response type for settings API
interface SettingsResponse {
  leaderboardVisible: boolean;
  locale: ValidLocale;
  plan: "free" | "pro" | "premium";
  // Data version info (PRD: GitHub数据版本管理)
  dataVersionLabel: string | null;
  // Data refresh info
  lastUpdated: number | null;
  updateStatus: string | null;
  // Pro refresh quota info
  canRefresh: boolean;
  nextRefreshAt: number | null;
}

/**
 * GET /api/settings - Get current user's settings
 */
settings.get("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    // Get user settings (may not exist yet)
    const existingSettings = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    // Get user's subscription plan
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );
    const userSubscription = await subscriptionService.getUserSubscription(
      user.id
    );

    const plan =
      userSubscription?.status === "active"
        ? (normalizePlanId(userSubscription.planId) as
            | "free"
            | "pro"
            | "premium")
        : "free";

    // Get contribution data for lastUpdated, updateStatus, and dataVersionLabel
    const contributeData = await db
      .select({
        lastUpdated: contributeDatas.lastUpdated,
        updateStatus: contributeDatas.updateStatus,
        dataVersionLabel: contributeDatas.dataVersionLabel,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, user.id))
      .limit(1);

    // Calculate refresh quota (Pro users: once per day)
    // 使用 DataVersionService 统一判断刷新配额（基于 userQuotas.dataRefreshLastAt）
    // 而不是 contributeDatas.lastFullUpdate，因为 fix data 也会更新 lastFullUpdate
    const isPro = plan === "pro" || plan === "premium";
    const dataVersionService = new DataVersionService(c.env.DB);
    const refreshQuota = await dataVersionService.checkRefreshQuota(
      user.id,
      isPro
    );
    const canRefresh = refreshQuota.canRefresh;
    const nextRefreshAt = refreshQuota.nextRefreshAt;

    // If settings don't exist, create default settings
    if (existingSettings.length === 0) {
      await db.insert(userSettings).values({
        userId: user.id,
        leaderboardVisible: true,
        locale: "en",
      });

      const response: SettingsResponse = {
        leaderboardVisible: true,
        locale: "en",
        plan,
        dataVersionLabel: contributeData[0]?.dataVersionLabel ?? null,
        lastUpdated: contributeData[0]?.lastUpdated ?? null,
        updateStatus: contributeData[0]?.updateStatus ?? null,
        canRefresh,
        nextRefreshAt: canRefresh ? null : nextRefreshAt,
      };

      return c.json({ success: true, data: response });
    }

    const userSettingsData = existingSettings[0];
    const response: SettingsResponse = {
      leaderboardVisible: userSettingsData.leaderboardVisible,
      locale: (userSettingsData.locale as ValidLocale) || "en",
      plan,
      dataVersionLabel: contributeData[0]?.dataVersionLabel ?? null,
      lastUpdated: contributeData[0]?.lastUpdated ?? null,
      updateStatus: contributeData[0]?.updateStatus ?? null,
      canRefresh,
      nextRefreshAt: canRefresh ? null : nextRefreshAt,
    };

    return c.json({ success: true, data: response });
  } catch (error) {
    return handleError(c, error, "Failed to fetch settings");
  }
});

/**
 * PUT /api/settings - Update user settings (partial update)
 */
settings.put("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const body = await c.req.json<{
      leaderboardVisible?: boolean;
      locale?: string;
    }>();

    // Validate locale if provided
    if (body.locale !== undefined && !isValidLocale(body.locale)) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        `Invalid locale. Must be one of: ${VALID_LOCALES.join(", ")}`
      );
    }

    // Build update object with only provided fields
    const updateData: Partial<{
      leaderboardVisible: boolean;
      locale: string;
      updatedAt: number;
    }> = {
      updatedAt: Date.now(),
    };

    if (body.leaderboardVisible !== undefined) {
      updateData.leaderboardVisible = body.leaderboardVisible;
    }
    if (body.locale !== undefined) {
      updateData.locale = body.locale;
    }

    // Ensure settings row exists (upsert pattern)
    const existingSettings = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    if (existingSettings.length === 0) {
      // Create with defaults + provided values
      await db.insert(userSettings).values({
        userId: user.id,
        leaderboardVisible: body.leaderboardVisible ?? true,
        locale: body.locale ?? "en",
      });
    } else {
      // Update existing settings
      await db
        .update(userSettings)
        .set(updateData)
        .where(eq(userSettings.userId, user.id));
    }

    // Fetch updated settings to return
    const updatedSettings = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    // Get subscription plan
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );
    const userSubscription = await subscriptionService.getUserSubscription(
      user.id
    );

    const plan =
      userSubscription?.status === "active"
        ? (normalizePlanId(userSubscription.planId) as
            | "free"
            | "pro"
            | "premium")
        : "free";

    // Get contribution data for lastUpdated, updateStatus, and dataVersionLabel
    const contributeData = await db
      .select({
        lastUpdated: contributeDatas.lastUpdated,
        updateStatus: contributeDatas.updateStatus,
        dataVersionLabel: contributeDatas.dataVersionLabel,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, user.id))
      .limit(1);

    // Calculate refresh quota (Pro users: once per day)
    // 使用 DataVersionService 统一判断刷新配额（基于 userQuotas.dataRefreshLastAt）
    // 而不是 contributeDatas.lastFullUpdate，因为 fix data 也会更新 lastFullUpdate
    const isPro = plan === "pro" || plan === "premium";
    const dataVersionService = new DataVersionService(c.env.DB);
    const refreshQuota = await dataVersionService.checkRefreshQuota(
      user.id,
      isPro
    );
    const canRefresh = refreshQuota.canRefresh;
    const nextRefreshAt = refreshQuota.nextRefreshAt;

    const userSettingsData = updatedSettings[0];
    const response: SettingsResponse = {
      leaderboardVisible: userSettingsData.leaderboardVisible,
      locale: (userSettingsData.locale as ValidLocale) || "en",
      plan,
      dataVersionLabel: contributeData[0]?.dataVersionLabel ?? null,
      lastUpdated: contributeData[0]?.lastUpdated ?? null,
      updateStatus: contributeData[0]?.updateStatus ?? null,
      canRefresh,
      nextRefreshAt: canRefresh ? null : nextRefreshAt,
    };

    return c.json({ success: true, data: response });
  } catch (error) {
    return handleError(c, error, "Failed to update settings");
  }
});

/**
 * GET /api/settings/data-history - Get data update history
 * PRD: GitHub数据版本管理与配额体系
 */
settings.get("/data-history", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const dataVersionService = new DataVersionService(c.env.DB);
    const history = await dataVersionService.getUpdateHistory(user.id, 10);

    return c.json({
      success: true,
      data: {
        history,
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch data history");
  }
});

/**
 * GET /api/settings/quota - Get user's quota information
 * PRD: GitHub数据版本管理与配额体系
 */
settings.get("/quota", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    // Get subscription status
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );
    const userSubscription = await subscriptionService.getUserSubscription(
      user.id
    );

    const plan =
      userSubscription?.status === "active"
        ? normalizePlanId(userSubscription.planId)
        : "free";
    const isPro = plan === "pro" || plan === "premium";

    // Get all quota information
    const [analysisQuota, imageQuota, refreshQuota] = await Promise.all([
      new AnalysisQuotaService(c.env.DB).checkQuota(user.id, isPro),
      new QuotaService(c.env.DB).checkQuota(user.id, isPro),
      new DataVersionService(c.env.DB).checkRefreshQuota(user.id, isPro),
    ]);

    return c.json({
      success: true,
      data: {
        plan,
        isPro,
        dataRefresh: {
          canRefresh: refreshQuota.canRefresh,
          nextRefreshAt: refreshQuota.nextRefreshAt,
        },
        aiAnalysis: {
          canAnalyze: analysisQuota.canAnalyze,
          lifetimeRemaining: analysisQuota.lifetimeRemaining,
          lifetimeUsed: analysisQuota.lifetimeUsed,
          lifetimeTotal: analysisQuota.lifetimeTotal,
          monthlyRemaining: analysisQuota.monthlyRemaining,
          monthlyUsed: analysisQuota.monthlyUsed,
          monthlyTotal: analysisQuota.monthlyTotal,
          monthlyResetAt: analysisQuota.monthlyResetAt,
        },
        aiPortrait: {
          canGenerate: imageQuota.canGenerate,
          lifetimeRemaining: imageQuota.lifetimeRemaining,
          lifetimeUsed: imageQuota.lifetimeUsed,
          lifetimeTotal: imageQuota.lifetimeTotal,
          monthlyRemaining: imageQuota.monthlyRemaining,
          monthlyUsed: imageQuota.monthlyUsed,
          monthlyTotal: imageQuota.monthlyTotal,
          monthlyResetAt: imageQuota.monthlyResetAt,
        },
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch quota information");
  }
});

export { settings };
