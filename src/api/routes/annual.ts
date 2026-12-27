import { Hono } from "hono";
import { ANNUAL_EXPIRED, ANNUAL_UPCOMING, annualRetiresAt, annualSeasonStatus, isAnnualId, parseAnnualYear } from "@/shared/annual";
import { isValidGitHubUsername } from "@/shared/github-login";
import type { Bindings } from "@/shared/types/bindings";
import { AnnualLimitError, createEdition, readEdition } from "@/services/annual/archive";
import { extractClientIp } from "@/services/anti-abuse/guardrails";
import { AccountTooNewError } from "@/services/github/annual-snapshot";
import { GitHubUpstreamError, ProfileNotFoundError } from "@/services/github/graphql-client";
import { logError, logWarn } from "../utils/logger";
import { errorResponse } from "../utils/response";
import { resolveAllowedCorsOrigin } from "../utils/origins";

export const annualRoutes = new Hono<{ Bindings: Bindings }>();

annualRoutes.post("/:year/:login", async c => {
  c.header("Cache-Control", "no-store");
  const year = parseAnnualYear(c.req.param("year"));
  const login = c.req.param("login");
  if (!year || !isValidGitHubUsername(login)) return errorResponse(c, 400, "年份或 GitHub 用户名无效。");
  const status = annualSeasonStatus(year);
  if (status !== 200) return errorResponse(c, status, status === 410 ? ANNUAL_EXPIRED : ANNUAL_UPCOMING);
  const origin = c.req.header("origin");
  if (origin && origin !== new URL(c.req.url).origin && !resolveAllowedCorsOrigin(origin, c.env.APP_URL)) {
    return errorResponse(c, 403, "请从本站打开年度回顾。");
  }
  if (c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return errorResponse(c, 400, "请使用 JSON 请求。");
  }
  try {
    // Only accept a login. No session, private profile, or client-supplied statistics enter the archive.
    const edition = await createEdition(c.env, login, year, extractClientIp(c.req.raw.headers));
    if (Date.now() >= annualRetiresAt(year)) return errorResponse(c, 410, ANNUAL_EXPIRED);
    return c.json(edition);
  } catch (error) {
    if (error instanceof ProfileNotFoundError) return errorResponse(c, 404, "没有找到这个 GitHub 账号。");
    if (error instanceof AccountTooNewError) return errorResponse(c, 404, "这一年，账号还没有注册。");
    if (error instanceof AnnualLimitError) return errorResponse(c, 429, "本小时的查询次数已用完，请稍后再试。");
    if (error instanceof GitHubUpstreamError) {
      logWarn("annual.github.unavailable", { code: error.code, status: error.statusCode });
      const status = error.statusCode === 429 ? 429 : error.statusCode === 504 ? 504 : 502;
      return errorResponse(c, status, "暂时无法读取 GitHub 公开记录，请稍后重试。");
    }
    logError("annual.creation.failed", { requestId: c.get("requestId") });
    return errorResponse(c, 503, "年度回顾暂时无法保存，请稍后再试。");
  }
});

annualRoutes.get("/:year/:id", async c => {
  c.header("Cache-Control", "no-store");
  const year = parseAnnualYear(c.req.param("year"));
  const id = c.req.param("id");
  if (!year || !isAnnualId(id)) return errorResponse(c, 400, "回顾地址无效。");
  const status = annualSeasonStatus(year);
  if (status !== 200) return errorResponse(c, status, status === 410 ? ANNUAL_EXPIRED : ANNUAL_UPCOMING);
  try {
    const edition = await readEdition(c.env.R2, year, id);
    if (!edition) return errorResponse(c, 404, "找不到这份年度回顾。");
    const remaining = annualRetiresAt(year) - Date.now();
    if (remaining <= 0) return errorResponse(c, 410, ANNUAL_EXPIRED);
    const ttl = Math.min(86_400, Math.floor(remaining / 1000));
    if (ttl > 0) c.header("Cache-Control", `public, max-age=${ttl}, immutable, must-revalidate`);
    return c.json(edition);
  } catch {
    logError("annual.read.failed", { requestId: c.get("requestId") });
    c.header("Retry-After", "5");
    return errorResponse(c, 503, "年度回顾暂时无法打开，请稍后重试。");
  }
});
