/**
 * Lean GitPortrait v4 Unified Profile Routes
 *
 * - GET  /api/profile/:username                  -> L1 Hard Data (2-Request GraphQL, 24h KV cache, public)
 * - POST /api/profile/:username/soul/stream      -> L2 Soul Card SSE stream (OpenAI gpt-6.2-sol primary, DeepSeek-Flash fallback, 7d KV cache, anti-abuse)
 * - GET  /api/profile/:username/portrait/status  -> L3 Free Portrait quota & eligibility status
 * - POST /api/profile/:username/portrait/generate -> L3 Free owner-only AI Portrait draw
 */

import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import type { SoulLocale } from "@/shared/types/profile";
import { resolveOptionalSessionUser } from "../middleware/auth";
import { logError, logWarn } from "../utils/logger";
import { errorResponse, HttpStatus } from "../utils/response";
import {
  parseJsonObject,
  parseOptionalString,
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
import { getUserGitHubTokenContext } from "../../services/github/user-github-token";
import {
  checkAndConsumeIpRateLimit,
  consumeDailyGlobalCap,
  extractClientIp,
  getDailyGlobalCapStatus,
  releaseDailyGlobalCap,
  verifyTurnstileToken,
} from "../../services/anti-abuse/guardrails";
import {
  generateSoulPortraitStream,
  getCachedSoulPortrait,
  getSoulLockKey,
  SOUL_LOCK_TTL_SECONDS,
  type SoulStreamEvent,
} from "../../services/soul/soul-service";
import {
  getPosterPreference,
  PosterPreferenceError,
  savePosterPreference,
  type PosterPreferenceInput,
} from "../../services/wallpapers/poster-preference";
import {
  generateFreeOwnerPortrait,
  getFreePortraitQuotaStatus,
  getPublicPortraitsByUsername,
  PortraitServiceError,
} from "../../services/portrait/free-portrait-service";
import { ImageClientError } from "../../services/portrait/image-clients/image-types";

const profileRoutes = new Hono<{ Bindings: Bindings }>();

// 兼容旧版查询参数和请求体，语言始终由服务端决定。
function parseLocale(_raw?: string | null): SoulLocale {
  return "zh";
}

/**
 * GET /api/profile/:username?locale=zh&refresh=0|1
 * Public, zero-login L1 hard data endpoint with 24h KV caching.
 */
profileRoutes.get("/:username", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  const locale = parseLocale(c.req.query("locale"));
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
      if (
        tokenCtx?.accessToken &&
        tokenCtx.includePrivateRepos &&
        tokenCtx.privateAccessStatus === "active"
      ) {
        userOAuthToken = tokenCtx.accessToken;
      }
    } catch {
      // Fallback to public PAT pool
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
      getCachedSoulPortrait(c.env.KV, profile.identity.login, locale),
      getPublicPortraitsByUsername(c.env.DB, profile.identity.login),
      getDailyGlobalCapStatus(c.env.KV, c.env, "soul"),
      getDailyGlobalCapStatus(c.env.KV, c.env, "portrait"),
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
      portraitImage: selectedPortrait
        ? {
            id: selectedPortrait.id,
            imageUrl: selectedPortrait.imageUrl,
            ...(selectedPortrait.tagline ? { tagline: selectedPortrait.tagline } : {}),
            movieWork: selectedPortrait.movieWork,
            movieRole: selectedPortrait.movieRole,
            createdAt: selectedPortrait.createdAt,
          }
        : null,
      runtimeConfig: {
        turnstileSiteKey: c.env.TURNSTILE_SITE_KEY?.trim() || null,
        soulDailyExhausted: soulCap.exhausted,
        portraitDailyExhausted: portraitCap.exhausted,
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
 * POST /api/profile/:username/soul/stream
 * Streams soul card generation via SSE (OpenAI gpt-6.2-sol primary, DeepSeek Flash fallback).
 * Body: { locale?: "zh", turnstileToken?: string }
 */
profileRoutes.post("/:username/soul/stream", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  let bodyLocale: string | undefined;
  let turnstileToken: string | undefined;
  try {
    const rawBody = await parseJsonObject(c, { allowEmpty: true });
    bodyLocale = parseOptionalString(rawBody, "locale", { maxLength: 16 });
    turnstileToken = parseOptionalString(rawBody, "turnstileToken", {
      maxLength: 4096,
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, err.message);
    }
    return errorResponse(c, HttpStatus.BAD_REQUEST, "请求体格式无效。");
  }

  const locale = parseLocale(bodyLocale || c.req.query("locale"));
  const clientIp = extractClientIp(c.req.raw.headers);

  // 1. Check 7-day KV cache first (zero cost, zero rate limit)
  const cached = await getCachedSoulPortrait(c.env.KV, username, locale);
  if (cached) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "done", result: cached })}\n\n`)
        );
        controller.close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  // 2. Anti-abuse checks for Cache Miss
  const turnstile = await verifyTurnstileToken(
    c.env,
    turnstileToken,
    clientIp
  );
  if (!turnstile.ok) {
    return c.json(
      { error: turnstile.reason, code: "TURNSTILE_REQUIRED" },
      HttpStatus.FORBIDDEN
    );
  }

  const globalCap = await getDailyGlobalCapStatus(c.env.KV, c.env, "soul");
  if (globalCap.exhausted) {
    return c.json(
      {
        error: "今日全站免费 AI 灵魂解读额度已满，明日 UTC 0 点恢复（硬核数据卡仍可照常使用）。",
        code: "DAILY_CAP_EXHAUSTED",
      },
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  const ipRl = await checkAndConsumeIpRateLimit(c.env.KV, clientIp, "soul");
  if (!ipRl.allowed) {
    return c.json(
      { error: ipRl.reason, code: ipRl.code },
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  // Concurrent dedupe check & early lock acquisition before slow upstream fetches
  const soulLockKey = getSoulLockKey(username, locale);
  let acquiredSoulLock = false;
  const releaseSoulLock = async () => {
    if (!acquiredSoulLock || !c.env.KV) return;
    acquiredSoulLock = false;
    try {
      await c.env.KV.delete(soulLockKey);
    } catch (error) {
      logWarn("profile.soul.lock_release_failed", { username, error });
    }
  };

  if (c.env.KV) {
    const inFlight = await c.env.KV.get(soulLockKey);
    if (inFlight) {
      return c.json(
        {
          error: "该账号正在生成灵魂解读，请 10 秒后刷新查看。",
          code: "SOUL_IN_PROGRESS",
        },
        409
      );
    }
    try {
      await c.env.KV.put(soulLockKey, "1", {
        expirationTtl: SOUL_LOCK_TTL_SECONDS,
      });
      acquiredSoulLock = true;
    } catch (error) {
      logWarn("profile.soul.lock_put_failed", { username, error });
    }
  }

  // 3. Shared results must always be generated from the public profile.
  let profile;
  try {
    profile = await fetchGitHubProfileV4({
      username,
      githubTokens: c.env.GITHUB_TOKENS,
      kv: c.env.KV,
    });
  } catch (err) {
    await releaseSoulLock();
    if (err instanceof ProfileNotFoundError) {
      return c.json({ error: err.message, code: err.code }, HttpStatus.NOT_FOUND);
    }
    return errorResponse(
      c,
      HttpStatus.SERVICE_UNAVAILABLE,
      "暂时无法读取 GitHub 记录，请稍后重试。"
    );
  }

  // 4. Reserve daily global cap before firing AI providers; rollback if generation fails.
  await consumeDailyGlobalCap(c.env.KV, c.env, "soul");

  const encoder = new TextEncoder();
  const env = c.env;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: SoulStreamEvent) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          // Stream closed by client
        }
      };

      try {
        await generateSoulPortraitStream(env, profile, locale, send);
      } catch (err) {
        logError("profile.soul.generation_failed", { username, error: err });
        await releaseDailyGlobalCap(env.KV, env, "soul");
        send({
          type: "error",
          code: "SOUL_GENERATION_FAILED",
          message: "灵魂解读暂时中断，请稍后重试。",
        });
      } finally {
        await releaseSoulLock();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
});

/**
 * GET /api/profile/:username/portrait/status
 * Returns owner free portrait quota & anti-sybil eligibility.
 */
profileRoutes.get("/:username/portrait/status", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  const sessionUser = await resolveOptionalSessionUser(c.env, c.req.raw.headers);

  const cachedProfile = await getCachedProfile(c.env.KV, username, false);
  if (!cachedProfile) {
    const clientIp = extractClientIp(c.req.raw.headers);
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
        kv: c.env.KV,
      }));
    const status = await getFreePortraitQuotaStatus(c.env, profile, sessionUser);
    return c.json(status);
  } catch (err) {
    if (err instanceof ProfileNotFoundError) {
      return c.json({ error: err.message, code: err.code }, HttpStatus.NOT_FOUND);
    }
    return errorResponse(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      "暂时无法查询肖像绘制资格，请稍后重试。"
    );
  }
});

/**
 * POST /api/profile/:username/portrait/generate
 * Owner-only free AI movie portrait generation.
 */
profileRoutes.post("/:username/portrait/generate", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  const sessionUser = await resolveOptionalSessionUser(c.env, c.req.raw.headers);
  if (!sessionUser) {
    return errorResponse(
      c,
      HttpStatus.UNAUTHORIZED,
      "请先使用 GitHub 登录。"
    );
  }
  if (sessionUser.username.toLowerCase() !== username.toLowerCase()) {
    return c.json(
      { error: "仅限本人绘制自己的电影肖像。", code: "NOT_OWNER" },
      HttpStatus.FORBIDDEN
    );
  }

  let bodyLocale: string | undefined;
  let turnstileToken: string | undefined;
  try {
    const rawBody = await parseJsonObject(c, { allowEmpty: true });
    bodyLocale = parseOptionalString(rawBody, "locale", { maxLength: 16 });
    turnstileToken = parseOptionalString(rawBody, "turnstileToken", {
      maxLength: 4096,
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, err.message);
    }
    return errorResponse(c, HttpStatus.BAD_REQUEST, "请求体格式无效。");
  }

  const locale = parseLocale(bodyLocale);
  const clientIp = extractClientIp(c.req.raw.headers);
  const turnstile = await verifyTurnstileToken(
    c.env,
    turnstileToken,
    clientIp
  );
  if (!turnstile.ok) {
    return c.json(
      { error: turnstile.reason, code: "TURNSTILE_REQUIRED" },
      HttpStatus.FORBIDDEN
    );
  }

  try {
    const profile = await fetchGitHubProfileV4({
      username,
      githubTokens: c.env.GITHUB_TOKENS,
      kv: c.env.KV,
    });

    const soul = await getCachedSoulPortrait(c.env.KV, profile.identity.login, locale);

    if (!soul) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "请等灵魂解读完成后再绘制肖像。"
      );
    }

    const result = await generateFreeOwnerPortrait(
      c.env,
      profile,
      soul,
      sessionUser
    );

    return c.json(result);
  } catch (err) {
    if (
      typeof PortraitServiceError === "function" &&
      err instanceof PortraitServiceError
    ) {
      return c.json({ error: err.message, code: err.code }, err.status);
    }
    if (err instanceof ProfileNotFoundError) {
      return c.json({ error: err.message, code: err.code }, HttpStatus.NOT_FOUND);
    }
    logError("profile.portrait.generate_failed", { username, error: err });
    const status =
      err instanceof GitHubUpstreamError || err instanceof ImageClientError
        ? 502
        : HttpStatus.INTERNAL_SERVER_ERROR;
    return errorResponse(c, status, "电影肖像绘制失败，请稍后重试。");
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

export { profileRoutes };
