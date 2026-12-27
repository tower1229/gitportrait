import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import { resolveOptionalSessionUser } from "../middleware/auth";
import { logError, logWarn } from "../utils/logger";
import { errorResponse, HttpStatus } from "../utils/response";
import {
  parseJsonObject,
  ValidationError,
} from "../utils/validation";
import {
  fetchGitHubProfileV4,
  getCachedProfile,
  GitHubUpstreamError,
  isValidGitHubUsername,
  normalizeGitHubUsername,
  ProfileNotFoundError,
} from "../../services/github/graphql-profile-fetcher";
import { acquireGenerationLock } from "../../services/anti-abuse/generation-lock";
import { getUserGitHubTokenContext, maintainGitHubTokens } from "../../services/github/user-github-token";
import { checkAndConsumeIpRateLimit, extractClientIp } from "../../services/anti-abuse/guardrails";
import { isDailyCapBlocked } from "../../services/anti-abuse/daily-cap";
import { getCachedSoulPortrait } from "../../services/soul/soul-cache";
import { getPublicPortraitsByUsername } from "../../services/portrait/free-portrait-service";
import {
  getPosterPreference,
  PosterPreferenceError,
  savePosterPreference,
  type PosterPreferenceInput,
} from "../../services/wallpapers/poster-preference";
import { soulRoutes } from "./soul";
import { profilePortraitRoutes } from "./profile-portrait";

const profileRoutes = new Hono<{ Bindings: Bindings }>();
profileRoutes.route("/", soulRoutes);
profileRoutes.route("/", profilePortraitRoutes);

/**
 * GET /api/profile/:username?locale=zh&refresh=0|1
 * Public, zero-login L1 hard data endpoint with 24h KV caching.
 */
profileRoutes.get("/:username", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  const wantsRefresh = c.req.query("refresh") === "1";
  const clientIp = extractClientIp(c.req.raw.headers);

  const sessionUser = await resolveOptionalSessionUser(c.env, c.req.raw.headers);
  const isOwner = Boolean(
    sessionUser &&
      sessionUser.username.toLowerCase() === username.toLowerCase()
  );

  let userOAuthToken: string | null = null;

  if (isOwner && sessionUser) {
    try {
      const tokenCtx = await getUserGitHubTokenContext(
        c.env.DB,
        c.env,
        sessionUser.id
      );
      if (tokenCtx?.maintenanceRequired) c.header("X-GitHub-Token-Maintenance", "required");
      if (
        tokenCtx?.accessToken &&
        tokenCtx.includePrivateRepos &&
        tokenCtx.privateAccessStatus === "active"
      ) {
        userOAuthToken = tokenCtx.accessToken;
      }
    } catch {
      // A failed OAuth lookup must not grant access to the owner's private cache.
      logWarn("profile.oauth.public_fallback");
    }
  }

  const forceRefresh = wantsRefresh && isOwner;
  const includePrivate = Boolean(userOAuthToken);
  const cacheOwnerId = includePrivate ? sessionUser?.id : undefined;
  const cachedProfile = !forceRefresh
    ? await getCachedProfile(c.env.KV, username, includePrivate, cacheOwnerId)
    : null;

  if (!cachedProfile) {
    const rl = await checkAndConsumeIpRateLimit(c.env.KV, clientIp, "profile");
    if (!rl.allowed) {
      return c.json(
        { error: rl.reason, code: rl.code },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  try {
    const profile =
      cachedProfile ??
      (await fetchGitHubProfileV4({
        username,
        githubTokens: c.env.GITHUB_TOKENS,
        userOAuthToken,
        includePrivate,
        ownerUserId: cacheOwnerId,
        kv: c.env.KV,
        forceRefresh: true,
      }));

    const [cachedSoul, portraits, soulCap, portraitCap, posterPreference] = await Promise.all([
      getCachedSoulPortrait(c.env.KV, profile.identity.login),
      getPublicPortraitsByUsername(c.env.DB, profile.identity.login, {
        ownerId: isOwner ? sessionUser?.id : undefined,
      }),
      isDailyCapBlocked(c.env, "soul"),
      isDailyCapBlocked(c.env, "portrait"),
      getPosterPreference(c.env.KV, profile.identity.login),
    ]);

    const selectedPortrait =
      (posterPreference?.portraitId
        ? portraits.find((item) => item.id === posterPreference.portraitId)
        : undefined) ??
      portraits[0] ??
      null;

    // The same URL may return owner-only statistics depending on the session.
    c.header("Cache-Control", "private, no-store");
    return c.json({
      ...profile,
      isOwner,
      posterPreference,
      cachedSoul,
      portraits,
      portraitImage: selectedPortrait,
      runtimeConfig: {
        turnstileSiteKey: c.env.TURNSTILE_SITE_KEY?.trim() || null,
        soulDailyExhausted: soulCap,
        portraitDailyExhausted: portraitCap,
      },
    });
  } catch (err) {
    if (err instanceof ProfileNotFoundError) {
      return c.json(
        { error: err.message, code: err.code },
        HttpStatus.NOT_FOUND
      );
    }
    if (err instanceof GitHubUpstreamError) {
      const status =
        err.statusCode === 429
          ? HttpStatus.TOO_MANY_REQUESTS
          : err.statusCode === 504
            ? 504
            : 502;
      return c.json(
        { error: status === 429 ? "请求过于频繁，请稍后重试。" : "GitHub 暂时无法响应，请稍后重试。", code: err.code },
        status
      );
    }
    logError("profile.fetch.unexpected_error", { username, error: err });
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      "暂时无法读取 GitHub 记录，请稍后重试。"
    );
  }
});

/**
 * PUT /api/profile/:username/preference
 * Save authenticated owner's default wallpaper background and metrics in KV.
 */
profileRoutes.put("/:username/preference", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名格式不正确。");
  }

  const sessionUser = await resolveOptionalSessionUser(c.env, c.req.raw.headers);
  if (!sessionUser) {
    return errorResponse(c, HttpStatus.UNAUTHORIZED, "请先登录后再保存默认海报偏好。");
  }
  if (sessionUser.username.toLowerCase() !== username.toLowerCase()) {
    return errorResponse(c, HttpStatus.FORBIDDEN, "只能修改自己的默认海报偏好。");
  }

  try {
    const rawBody = await parseJsonObject(c);
    if (
      rawBody.wallpaperId !== undefined &&
      rawBody.wallpaperId !== null &&
      typeof rawBody.wallpaperId !== "string"
    ) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "wallpaperId 格式无效");
    }
    if (
      rawBody.metrics !== undefined &&
      rawBody.metrics !== null &&
      !Array.isArray(rawBody.metrics)
    ) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "metrics 必须是 4 个不重复的合法指标键"
      );
    }
    if (
      rawBody.backgroundMode !== undefined &&
      rawBody.backgroundMode !== null &&
      typeof rawBody.backgroundMode !== "string"
    ) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "backgroundMode 格式无效");
    }
    if (
      rawBody.portraitId !== undefined &&
      rawBody.portraitId !== null &&
      typeof rawBody.portraitId !== "string"
    ) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "portraitId 格式无效");
    }
    if (
      rawBody.avatarMode !== undefined &&
      rawBody.avatarMode !== null &&
      typeof rawBody.avatarMode !== "string"
    ) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "avatarMode 格式无效");
    }

    const preference = await savePosterPreference(
      c.env.KV,
      sessionUser.username,
      rawBody as PosterPreferenceInput
    );
    return c.json({ preference });
  } catch (err) {
    if (err instanceof ValidationError) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, err.message);
    }
    if (err instanceof PosterPreferenceError) {
      return errorResponse(c, err.status, err.message);
    }
    logError("profile.preference.save_failed", { username, error: err });
    return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, "保存默认海报偏好失败。");
  }
});

profileRoutes.post("/:username/github-token", async c => {
  const user = await resolveOptionalSessionUser(c.env, c.req.raw.headers);
  if (!user) return errorResponse(c, HttpStatus.UNAUTHORIZED, "请先登录。");
  const login = normalizeGitHubUsername(c.req.param("username"));
  if (login.toLowerCase() !== user.username.toLowerCase()) {
    return errorResponse(c, HttpStatus.FORBIDDEN, "仅限本人维护授权。");
  }
  if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "请使用 JSON 请求。");
  }
  c.header("Cache-Control", "private, no-store");
  try {
    const lock = await acquireGenerationLock(c.env.DB, `oauth:${user.id}`, 30_000);
    if (!lock) return c.json({ reload: false }, 409);
    try {
      await maintainGitHubTokens(c.env.DB, c.env, user.id);
      const context = await getUserGitHubTokenContext(c.env.DB, c.env, user.id);
      return c.json({ reload: context?.privateAccessStatus === "active" });
    } finally {
      await lock.release();
    }
  } catch {
    logWarn("profile.token_maintenance.failed");
    return errorResponse(c, HttpStatus.SERVICE_UNAVAILABLE, "暂时无法维护授权。");
  }
});

export { profileRoutes };
