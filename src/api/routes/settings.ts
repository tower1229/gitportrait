import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type { PrivateAccessStatus } from "@/shared/types/api";
import { authMiddleware } from "../middleware/auth";
import { handleError } from "../utils/response";
import { userSettings } from "../../services/db/schema";
import { getProfileCacheKey } from "../../services/github/graphql-profile-fetcher";
import { evaluatePrivateAccess } from "../../services/github/user-github-token";

const settings = new Hono<{ Bindings: Bindings }>();

export interface UserSettingsData {
  includePrivateRepos: boolean;
  privateAccessStatus: PrivateAccessStatus;
}

async function getSettingsResponse(
  binding: D1Database,
  userId: string,
  includePrivateRepos: boolean
): Promise<{ success: true; data: UserSettingsData }> {
  const access = await evaluatePrivateAccess(binding, userId);

  return {
    success: true,
    data: {
      includePrivateRepos,
      privateAccessStatus: access.status,
    },
  };
}

settings.get("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const [existing] = await db
      .select({ includePrivateRepos: userSettings.includePrivateRepos })
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    const includePrivateRepos = existing?.includePrivateRepos ?? true;
    if (!existing) {
      await db.insert(userSettings).values({
        userId: user.id,
        leaderboardVisible: true,
        locale: "zh",
        includePrivateRepos,
      });
    }

    return c.json(await getSettingsResponse(c.env.DB, user.id, includePrivateRepos));
  } catch (error) {
    return handleError(c, error, "暂时无法读取设置。");
  }
});

settings.put("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const body = await c.req.json<{ includePrivateRepos?: boolean }>();

    const [existing] = await db
      .select({ includePrivateRepos: userSettings.includePrivateRepos })
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    const nextValue =
      body.includePrivateRepos !== undefined
        ? body.includePrivateRepos
        : (existing?.includePrivateRepos ?? true);

    if (!existing) {
      await db.insert(userSettings).values({
        userId: user.id,
        leaderboardVisible: true,
        locale: "zh",
        includePrivateRepos: nextValue,
      });
    } else if (body.includePrivateRepos !== undefined) {
      await db
        .update(userSettings)
        .set({ includePrivateRepos: nextValue, updatedAt: Date.now() })
        .where(eq(userSettings.userId, user.id));
    }

    if (
      body.includePrivateRepos !== undefined &&
      body.includePrivateRepos !== existing?.includePrivateRepos &&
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

    return c.json(await getSettingsResponse(c.env.DB, user.id, nextValue));
  } catch (error) {
    return handleError(c, error, "暂时无法保存设置。");
  }
});

export { settings };
