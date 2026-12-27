import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import { logError } from "../utils/logger";
import { errorResponse, HttpStatus } from "../utils/response";
import { parseGenerationRequest } from "./generation-request";
import { getCachedSoulPortrait } from "../../services/soul/soul-cache";
import {
  checkAndConsumeIpRateLimit,
  extractClientIp,
  verifyTurnstileToken,
} from "../../services/anti-abuse/guardrails";
import { resolveOptionalSessionUser } from "../middleware/auth";
import {
  fetchGitHubProfileV4,
  getCachedProfile,
  GitHubUpstreamError,
  isValidGitHubUsername,
  normalizeGitHubUsername,
  ProfileNotFoundError,
} from "../../services/github/graphql-profile-fetcher";
import {
  generateFreeOwnerPortrait,
  getFreePortraitQuotaStatus,
  PortraitServiceError,
} from "../../services/portrait/free-portrait-service";
import { ImageClientError } from "../../services/portrait/image-clients/image-types";

export const profilePortraitRoutes = new Hono<{ Bindings: Bindings }>();

/**
 * GET /api/profile/:username/portrait/status
 * Returns owner free portrait quota & anti-sybil eligibility.
 */
profilePortraitRoutes.get("/:username/portrait/status", async (c) => {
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
profilePortraitRoutes.post("/:username/portrait/generate", async (c) => {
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

  const input = await parseGenerationRequest(c);
  if (input instanceof Response) return input;
  const clientIp = extractClientIp(c.req.raw.headers);
  const turnstile = await verifyTurnstileToken(
    c.env,
    input.turnstileToken,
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

    const soul = await getCachedSoulPortrait(c.env.KV, profile.identity.login, "zh", "portrait");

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
    if (err instanceof PortraitServiceError) {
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
