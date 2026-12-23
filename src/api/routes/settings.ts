import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import type { APIContracts } from "@/shared/types/api/contracts";
import type { Bindings } from "@/shared/types/platform/bindings";
import { authMiddleware } from "../middleware/auth";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { userSettings, contributeDatas } from "../../services/db/schema";
import { DataVersionService } from "../../services/data-version-service";
import { getProfileCacheKey } from "../../services/github/graphql-profile-fetcher";
import { evaluatePrivateAccess } from "../../services/github/user-github-token";

const settings = new Hono<{ Bindings: Bindings }>();

type Preferences = Pick<
  typeof userSettings.$inferSelect,
  "leaderboardVisible" | "locale" | "includePrivateRepos"
>;

const defaults: Preferences = {
  leaderboardVisible: true,
  locale: "zh",
  includePrivateRepos: true,
};

async function getSettingsResponse(
  binding: D1Database,
  userId: string,
  preferences: Preferences
): Promise<APIContracts.Settings.Response> {
  const [[contribution], refresh, access] = await Promise.all([
    drizzle(binding)
      .select({
        lastUpdated: contributeDatas.lastUpdated,
        updateStatus: contributeDatas.updateStatus,
        dataVersionLabel: contributeDatas.dataVersionLabel,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .limit(1),
    new DataVersionService(binding).checkRefreshQuota(userId),
    evaluatePrivateAccess(binding, userId),
  ]);

  return {
    success: true,
    data: {
      leaderboardVisible: preferences.leaderboardVisible,
      locale: "zh",
      includePrivateRepos: preferences.includePrivateRepos,
      privateAccessStatus: access.status,
      dataVersionLabel: contribution?.dataVersionLabel ?? null,
      lastUpdated: contribution?.lastUpdated ?? null,
      updateStatus: contribution?.updateStatus ?? null,
      canRefresh: refresh.canRefresh,
      nextRefreshAt: refresh.canRefresh ? null : refresh.nextRefreshAt,
    },
  };
}

settings.get("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const [existing] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    if (!existing) {
      await db.insert(userSettings).values({ userId: user.id, ...defaults });
    }

    return c.json(await getSettingsResponse(c.env.DB, user.id, existing ?? defaults));
  } catch (error) {
    return handleError(c, error, "暂时无法读取设置。");
  }
});

/**
 * PUT /api/settings - Update user settings (partial update)
 */
settings.put("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const body = await c.req.json<Partial<Preferences>>();

    // Validate locale if provided
    if (body.locale !== undefined && body.locale !== "zh") {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "仅支持中文（zh）。"
      );
    }

    const updates: Partial<Preferences> = { locale: "zh" };
    if (body.leaderboardVisible !== undefined) {
      updates.leaderboardVisible = body.leaderboardVisible;
    }
    if (body.includePrivateRepos !== undefined) {
      updates.includePrivateRepos = body.includePrivateRepos;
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
        ...defaults,
        ...updates,
      });
    } else {
      // Update existing settings
      await db
        .update(userSettings)
        .set({ ...updates, updatedAt: Date.now() })
        .where(eq(userSettings.userId, user.id));
    }

    // Clear both views before the owner reloads their profile.
    if (
      body.includePrivateRepos !== undefined &&
      body.includePrivateRepos !== existingSettings[0]?.includePrivateRepos &&
      user.username &&
      c.env.KV
    ) {
      const results = await Promise.allSettled([
        c.env.KV.delete(getProfileCacheKey(user.username, false)),
        c.env.KV.delete(getProfileCacheKey(user.username, true)),
      ]);
      if (results.some((result) => result.status === "rejected")) {
        console.warn("[Settings] Failed to invalidate profile cache");
      }
    }

    // Fetch updated settings to return
    const updatedSettings = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    return c.json(await getSettingsResponse(c.env.DB, user.id, updatedSettings[0]));
  } catch (error) {
    return handleError(c, error, "暂时无法保存设置。");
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
    return handleError(c, error, "暂时无法读取更新记录。");
  }
});

export { settings };
