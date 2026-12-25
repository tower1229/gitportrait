import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type { PrivateAccessStatus } from "@/shared/types/api";
import { authMiddleware } from "../middleware/auth";
import { logWarn } from "../utils/logger";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import {
  parseJsonObject,
  parseOptionalBoolean,
  ValidationError,
} from "../utils/validation";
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

    const includePrivateRepos = existing?.includePrivateRepos ?? false;

    return c.json(
      await getSettingsResponse(c.env.DB, user.id, includePrivateRepos)
    );
  } catch (error) {
    return handleError(c, error, "暂时无法读取设置。");
  }
});

settings.put("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const db = drizzle(c.env.DB);

  try {
    const body = await parseJsonObject(c);
    const includePrivateRepos = parseOptionalBoolean(
      body,
      "includePrivateRepos"
    );

    const [existing] = await db
      .select({ includePrivateRepos: userSettings.includePrivateRepos })
      .from(userSettings)
      .where(eq(userSettings.userId, user.id))
      .limit(1);

    const previousValue = existing?.includePrivateRepos ?? false;
    const nextValue =
      includePrivateRepos !== undefined ? includePrivateRepos : previousValue;

    if (!existing) {
      await db.insert(userSettings).values({
        userId: user.id,
        locale: "zh",
        includePrivateRepos: nextValue,
      });
    } else if (includePrivateRepos !== undefined) {
      await db
        .update(userSettings)
        .set({ includePrivateRepos: nextValue, updatedAt: Date.now() })
        .where(eq(userSettings.userId, user.id));
    }

    if (
      includePrivateRepos !== undefined &&
      includePrivateRepos !== previousValue &&
      user.username &&
      c.env.KV
    ) {
      const results = await Promise.allSettled([
        c.env.KV.delete(getProfileCacheKey(user.username, false)),
        c.env.KV.delete(getProfileCacheKey(user.username, true, user.id)),
        c.env.KV.delete(getProfileCacheKey(user.username, true)),
      ]);
      if (results.some((result) => result.status === "rejected")) {
        logWarn("settings.cache_invalidation_failed", {
          userId: user.id,
        });
      }
    }

    return c.json(await getSettingsResponse(c.env.DB, user.id, nextValue));
  } catch (error) {
    if (error instanceof ValidationError) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, error.message);
    }
    return handleError(c, error, "暂时无法保存设置。");
  }
});

export { settings };
