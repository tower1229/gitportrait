/**
 * Anti-Abuse & Cost Guardrails for Free-Tier GitPortrait v4
 *
 * Defense-in-depth layers:
 * 1. Global Daily Hard Caps (KV UTC day counters, configurable via wrangler vars, 0 = instant kill switch)
 * 2. IP Sliding Window Rate Limits (only charged on Cache Miss)
 * 3. Cloudflare Turnstile verification (active whenever TURNSTILE_SECRET_KEY is configured)
 * 4. Account Anti-Sybil eligibility check for expensive L3 AI portrait image generation
 */

import type { Bindings, KVNamespaceLike } from "@/shared/types/bindings";
import type { ProfileDataResponse } from "@/shared/types/profile";
import { logWarn } from "@/api/utils/logger";

export const DEFAULT_DAILY_AI_TEXT_LIMIT = 1000;
export const DEFAULT_DAILY_PORTRAIT_LIMIT = 40;
export const DEFAULT_USER_PORTRAIT_LIMIT = 2;

export const IP_LIMITS = {
  profileHourly: 30,
  soulHourly: 6,
  soulDaily: 15,
} as const;

export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

export function getGuardrailLimits(env: Partial<Bindings>) {
  return {
    dailyAiTextLimit: parsePositiveInt(
      env.DAILY_AI_TEXT_LIMIT,
      DEFAULT_DAILY_AI_TEXT_LIMIT
    ),
    dailyPortraitLimit: parsePositiveInt(
      env.DAILY_PORTRAIT_LIMIT,
      DEFAULT_DAILY_PORTRAIT_LIMIT
    ),
    userPortraitLimit: parsePositiveInt(
      env.USER_PORTRAIT_LIMIT,
      DEFAULT_USER_PORTRAIT_LIMIT
    ),
  };
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getUtcHourKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 13);
}

export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("CF-Connecting-IP");
  if (cfIp) return cfIp.trim();
  const forwarded = headers.get("X-Forwarded-For");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local-dev";
}

async function readCounter(
  kv: KVNamespaceLike | undefined,
  key: string
): Promise<number> {
  if (!kv) return 0;
  try {
    const val = await kv.get(key);
    const n = val ? Number.parseInt(val, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (error) {
    logWarn("guardrails.kv_read_failed", { key, error });
    return 0;
  }
}

async function writeCounter(
  kv: KVNamespaceLike,
  key: string,
  value: number,
  ttlSeconds: number
): Promise<void> {
  try {
    await kv.put(key, String(Math.max(0, value)), { expirationTtl: ttlSeconds });
  } catch (error) {
    logWarn("guardrails.kv_write_failed", { key, ttlSeconds, error });
  }
}

async function incrementCounter(
  kv: KVNamespaceLike | undefined,
  key: string,
  ttlSeconds: number
): Promise<number> {
  if (!kv) return 1;
  const current = await readCounter(kv, key);
  const next = current + 1;
  await writeCounter(kv, key, next, ttlSeconds);
  return next;
}

async function decrementCounter(
  kv: KVNamespaceLike | undefined,
  key: string,
  ttlSeconds: number
): Promise<number> {
  if (!kv) return 0;
  const current = await readCounter(kv, key);
  const next = Math.max(0, current - 1);
  if (current > 0) {
    await writeCounter(kv, key, next, ttlSeconds);
  }
  return next;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  reason?: string;
  code?: string;
  retryAfterSeconds?: number;
}

export async function checkAndConsumeIpRateLimit(
  kv: KVNamespaceLike | undefined,
  ip: string,
  scope: "profile" | "soul"
): Promise<RateLimitCheckResult> {
  if (!kv) return { allowed: true };

  const hourKey = `rl:${scope}:h:${getUtcHourKey()}:${ip}`;
  const hourLimit =
    scope === "profile" ? IP_LIMITS.profileHourly : IP_LIMITS.soulHourly;
  const hourUsed = await readCounter(kv, hourKey);

  if (hourUsed >= hourLimit) {
    return {
      allowed: false,
      code: "IP_RATE_LIMITED",
      reason:
        scope === "soul"
          ? "当前 IP 本小时的灵魂解读次数已用完，请稍后再试。"
          : "当前 IP 本小时的查询次数已用完，请稍后再试。",
      retryAfterSeconds: 1800,
    };
  }

  if (scope === "soul") {
    const dayKey = `rl:soul:d:${getUtcDateKey()}:${ip}`;
    const dayUsed = await readCounter(kv, dayKey);
    if (dayUsed >= IP_LIMITS.soulDaily) {
      return {
        allowed: false,
        code: "IP_DAILY_RATE_LIMITED",
        reason: "当前 IP 今日的灵魂解读次数已用完，UTC 0 点恢复。",
        retryAfterSeconds: 3600,
      };
    }
    await incrementCounter(kv, dayKey, 86400);
  }

  await incrementCounter(kv, hourKey, 3600);
  return { allowed: true };
}

export interface DailyCapStatus {
  used: number;
  limit: number;
  remaining: number;
  exhausted: boolean;
}

export async function getDailyGlobalCapStatus(
  kv: KVNamespaceLike | undefined,
  env: Partial<Bindings>,
  kind: "soul" | "portrait"
): Promise<DailyCapStatus> {
  const limits = getGuardrailLimits(env);
  const limit =
    kind === "soul" ? limits.dailyAiTextLimit : limits.dailyPortraitLimit;
  if (limit <= 0) {
    return { used: 0, limit: 0, remaining: 0, exhausted: true };
  }
  const key = `daily_cap:${kind}:${getUtcDateKey()}`;
  const used = await readCounter(kv, key);
  const remaining = Math.max(0, limit - used);
  return {
    used,
    limit,
    remaining,
    exhausted: used >= limit,
  };
}

export async function consumeDailyGlobalCap(
  kv: KVNamespaceLike | undefined,
  env: Partial<Bindings>,
  kind: "soul" | "portrait"
): Promise<DailyCapStatus> {
  const status = await getDailyGlobalCapStatus(kv, env, kind);
  if (status.exhausted) return status;
  const key = `daily_cap:${kind}:${getUtcDateKey()}`;
  const nextUsed = await incrementCounter(kv, key, 26 * 3600);
  return {
    used: nextUsed,
    limit: status.limit,
    remaining: Math.max(0, status.limit - nextUsed),
    exhausted: nextUsed >= status.limit,
  };
}

/**
 * Rolls back a previously reserved daily global cap unit when an upstream call fails.
 */
export async function releaseDailyGlobalCap(
  kv: KVNamespaceLike | undefined,
  env: Partial<Bindings>,
  kind: "soul" | "portrait"
): Promise<DailyCapStatus> {
  const limits = getGuardrailLimits(env);
  const limit =
    kind === "soul" ? limits.dailyAiTextLimit : limits.dailyPortraitLimit;
  if (limit <= 0) {
    return { used: 0, limit: 0, remaining: 0, exhausted: true };
  }
  const key = `daily_cap:${kind}:${getUtcDateKey()}`;
  const nextUsed = await decrementCounter(kv, key, 26 * 3600);
  return {
    used: nextUsed,
    limit,
    remaining: Math.max(0, limit - nextUsed),
    exhausted: nextUsed >= limit,
  };
}

/**
 * Cloudflare Turnstile Verification
 * Automatically bypassed when TURNSTILE_SECRET_KEY is unset (local dev).
 */
export async function verifyTurnstileToken(
  env: Partial<Bindings>,
  token: string | undefined | null,
  clientIp: string
): Promise<{ ok: boolean; reason?: string }> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: true };
  }

  if (!token || !token.trim()) {
    return {
      ok: false,
      reason: "请先完成人机验证。",
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token.trim(),
      remoteip: clientIp,
    });
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) {
      return { ok: false, reason: "人机验证服务暂时不可用。" };
    }
    const json = (await res.json()) as { success?: boolean };
    if (!json.success) {
      return {
        ok: false,
        reason: "人机验证未通过，请重试。",
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "人机验证超时，请重试。" };
  }
}

/**
 * Anti-Sybil eligibility check for expensive free AI portrait image generation.
 * Blocks brand-new empty burner GitHub accounts.
 */
export function checkPortraitAccountEligibility(
  profile: ProfileDataResponse,
  nowMs = Date.now()
): { eligible: boolean; reason?: string } {
  const createdMs = new Date(profile.identity.createdAt).getTime();
  const ageDays = Number.isFinite(createdMs)
    ? (nowMs - createdMs) / (24 * 3600 * 1000)
    : 0;

  if (ageDays < 7) {
    return {
      eligible: false,
      reason:
        "GitHub 账号注册满 7 天后可绘制",
    };
  }

  const hasActivity =
    profile.identity.publicOwnedRepos > 0 ||
    profile.rhythm.lastYearTotal > 0 ||
    profile.stats.careerTotal > 0;

  if (!hasActivity) {
    return {
      eligible: false,
      reason:
        "至少需要一个公开仓库或一次贡献才能绘制",
    };
  }

  return { eligible: true };
}
