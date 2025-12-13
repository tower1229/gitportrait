/**
 * Settings API Routes
 *
 * PRD-02: User Settings endpoints for privacy, display preferences, and locale.
 */

import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq, sql } from "drizzle-orm";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { userSettings, contributeDatas } from "../../services/db/schema";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { isValidTemplateType } from "../../shared/constants/templates";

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
  defaultTemplateType: string | null;
  defaultBackgroundId: string | null;
  includeAiTaglineByDefault: boolean;
  locale: ValidLocale;
  plan: "free" | "pro" | "premium";
  // Data refresh info
  lastUpdated: number | null;
  updateStatus: string | null;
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
        ? (userSubscription.planId as "free" | "pro" | "premium")
        : "free";

    // Get contribution data for lastUpdated and updateStatus
    const contributeData = await db
      .select({
        lastUpdated: contributeDatas.lastUpdated,
        updateStatus: contributeDatas.updateStatus,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, user.id))
      .limit(1);

    // If settings don't exist, create default settings
    if (existingSettings.length === 0) {
      await db.insert(userSettings).values({
        userId: user.id,
        leaderboardVisible: true,
        defaultTemplateType: null,
        defaultBackgroundId: null,
        includeAiTaglineByDefault: true,
        locale: "en",
      });

      const response: SettingsResponse = {
        leaderboardVisible: true,
        defaultTemplateType: null,
        defaultBackgroundId: null,
        includeAiTaglineByDefault: true,
        locale: "en",
        plan,
        lastUpdated: contributeData[0]?.lastUpdated ?? null,
        updateStatus: contributeData[0]?.updateStatus ?? null,
      };

      return c.json({ success: true, data: response });
    }

    const userSettingsData = existingSettings[0];
    const response: SettingsResponse = {
      leaderboardVisible: userSettingsData.leaderboardVisible,
      defaultTemplateType: userSettingsData.defaultTemplateType,
      defaultBackgroundId: userSettingsData.defaultBackgroundId,
      includeAiTaglineByDefault: userSettingsData.includeAiTaglineByDefault,
      locale: (userSettingsData.locale as ValidLocale) || "en",
      plan,
      lastUpdated: contributeData[0]?.lastUpdated ?? null,
      updateStatus: contributeData[0]?.updateStatus ?? null,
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
      defaultTemplateType?: string | null;
      defaultBackgroundId?: string | null;
      includeAiTaglineByDefault?: boolean;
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

    // Validate templateType if provided
    if (
      body.defaultTemplateType !== undefined &&
      body.defaultTemplateType !== null &&
      !isValidTemplateType(body.defaultTemplateType)
    ) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "Invalid template type");
    }

    // Build update object with only provided fields
    const updateData: Partial<{
      leaderboardVisible: boolean;
      defaultTemplateType: string | null;
      defaultBackgroundId: string | null;
      includeAiTaglineByDefault: boolean;
      locale: string;
      updatedAt: number;
    }> = {
      updatedAt: Date.now(),
    };

    if (body.leaderboardVisible !== undefined) {
      updateData.leaderboardVisible = body.leaderboardVisible;
    }
    if (body.defaultTemplateType !== undefined) {
      updateData.defaultTemplateType = body.defaultTemplateType;
    }
    if (body.defaultBackgroundId !== undefined) {
      updateData.defaultBackgroundId = body.defaultBackgroundId;
    }
    if (body.includeAiTaglineByDefault !== undefined) {
      updateData.includeAiTaglineByDefault = body.includeAiTaglineByDefault;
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
        defaultTemplateType: body.defaultTemplateType ?? null,
        defaultBackgroundId: body.defaultBackgroundId ?? null,
        includeAiTaglineByDefault: body.includeAiTaglineByDefault ?? true,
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
        ? (userSubscription.planId as "free" | "pro" | "premium")
        : "free";

    // Get contribution data for lastUpdated and updateStatus
    const contributeData = await db
      .select({
        lastUpdated: contributeDatas.lastUpdated,
        updateStatus: contributeDatas.updateStatus,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, user.id))
      .limit(1);

    const userSettingsData = updatedSettings[0];
    const response: SettingsResponse = {
      leaderboardVisible: userSettingsData.leaderboardVisible,
      defaultTemplateType: userSettingsData.defaultTemplateType,
      defaultBackgroundId: userSettingsData.defaultBackgroundId,
      includeAiTaglineByDefault: userSettingsData.includeAiTaglineByDefault,
      locale: (userSettingsData.locale as ValidLocale) || "en",
      plan,
      lastUpdated: contributeData[0]?.lastUpdated ?? null,
      updateStatus: contributeData[0]?.updateStatus ?? null,
    };

    return c.json({ success: true, data: response });
  } catch (error) {
    return handleError(c, error, "Failed to update settings");
  }
});

export { settings };
