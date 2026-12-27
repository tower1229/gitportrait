import { drizzle } from "drizzle-orm/d1";
import { and, eq, gte, or, sql } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type { FreePortraitQuotaStatus, PortraitRecord, ProfileDataResponse } from "@/shared/types/profile";
import { aiPortraits } from "../db/schema";
import { checkPortraitAccountEligibility, getGuardrailLimits } from "../anti-abuse/guardrails";
import { getDailyGlobalCapStatus, type DailyCapStatus } from "../anti-abuse/daily-cap";
import { getPublicPortraitsByUsername, PORTRAIT_LIST_LIMIT } from "./portrait-storage";
import { ImageConfigFactory } from "./image-clients/image-factory";
import { IMAGE_PROVIDER_CONFIG } from "./image-clients/image-types";

// Cover the full fallback chain plus D1 and R2 time. The lease and the
// generating row must agree on when an abandoned draw can be retried.
export function portraitLockTtlMs(env: Bindings) {
  const maxAttempts = Object.keys(IMAGE_PROVIDER_CONFIG).length;
  return maxAttempts * ImageConfigFactory.timeoutMs(env) + 15_000;
}

type SessionUser = { id: string; username: string };

type PortraitServiceErrorStatus = 400 | 403 | 409 | 429 | 503;

export class PortraitServiceError extends Error {
  readonly status: PortraitServiceErrorStatus;
  readonly code: string;

  constructor(
    message: string,
    status: PortraitServiceErrorStatus,
    code: string
  ) {
    super(message);
    this.name = "PortraitServiceError";
    this.status = status;
    this.code = code;
  }
}

interface UserPortraitUsage {
  totalUsed: number;
  doneCount: number;
  activeGenerating: number;
}

async function getUserPortraitUsage(
  env: Bindings,
  userId: string,
): Promise<UserPortraitUsage> {
  const db = drizzle(env.DB);
  const cutoff = Date.now() - portraitLockTtlMs(env);
  const row = await db
    .select({
      count: sql<number>`count(*)`,
      activeGenerating: sql<number>`coalesce(sum(case when ${aiPortraits.status} = 'generating_image' then 1 else 0 end), 0)`,
    })
    .from(aiPortraits)
    .where(
      and(
        eq(aiPortraits.userId, userId),
        or(
          eq(aiPortraits.status, "done"),
          and(
            eq(aiPortraits.status, "generating_image"),
            gte(aiPortraits.imageGenerationStartedAt, cutoff)
          )
        )
      )
    )
    .get();

  const totalUsed = Number(row?.count ?? 0);
  const activeGenerating = Number(row?.activeGenerating ?? 0);
  return {
    totalUsed,
    doneCount: totalUsed - activeGenerating,
    activeGenerating,
  };
}

function userLimitError(limit: number) {
  return new PortraitServiceError(`本账号的 ${limit} 次免费绘制机会已用完。`, 429, "USER_QUOTA_EXHAUSTED");
}

export function portraitBusy() {
  return new PortraitServiceError("电影肖像正在绘制中，请稍候。", 409, "PORTRAIT_IN_PROGRESS");
}

export function portraitCapExhausted() {
  return new PortraitServiceError("今日全站肖像名额已满，UTC 0 点恢复。", 429, "DAILY_CAP_EXHAUSTED");
}

function availability(userUsed: number, userLimit: number, daily: DailyCapStatus) {
  if (userUsed >= userLimit) return userLimitError(userLimit);
  if (daily.exhausted) return portraitCapExhausted();
}

function quotaFields(userUsed: number, userLimit: number, daily: DailyCapStatus, portraits: PortraitRecord[]) {
  return {
    userUsed,
    userLimit,
    userRemaining: Math.max(0, userLimit - userUsed),
    dailyGlobalUsed: daily.used,
    dailyGlobalLimit: daily.limit,
    dailyGlobalRemaining: daily.remaining,
    latestPortrait: portraits[0] ?? null,
    portraits,
  };
}

export async function checkPortraitQuota(
  env: Bindings,
  profile: ProfileDataResponse,
  session: SessionUser | null,
): Promise<{ status: FreePortraitQuotaStatus; denial?: PortraitServiceError }> {
  const { userPortraitLimit } = getGuardrailLimits(env);
  const daily = await getDailyGlobalCapStatus(env, "portrait");
  const portraits = await getPublicPortraitsByUsername(env.DB, profile.identity.login);
  const isOwner = session?.username.toLowerCase() === profile.identity.login.toLowerCase();
  const usage = session ? await getUserPortraitUsage(env, session.id) : null;
  const used = usage?.totalUsed ?? 0;

  let denial: PortraitServiceError | undefined;
  if (!session) {
    denial = new PortraitServiceError("使用 GitHub 登录后即可为本人免费绘制电影肖像。", 403, "NOT_OWNER");
  } else if (!isOwner) {
    denial = new PortraitServiceError("仅限本人绘制自己的电影肖像。", 403, "NOT_OWNER");
  } else if (usage?.activeGenerating) {
    denial = portraitBusy();
  } else {
    denial = availability(used, userPortraitLimit, daily);
    if (!denial) {
      const account = checkPortraitAccountEligibility(profile);
      if (!account.eligible) {
        denial = new PortraitServiceError(account.reason ?? "当前账号暂不符合肖像绘制条件。", 403, "ACCOUNT_INELIGIBLE");
      }
    }
  }

  return {
    denial,
    status: {
      authenticated: Boolean(session),
      isOwner,
      eligible: !denial,
      ineligibleReason: denial?.message,
      ...quotaFields(used, userPortraitLimit, daily, portraits),
    },
  };
}

// Another draw may have finished between the eligibility read and lock acquisition.
export async function verifyPortraitReservation(env: Bindings, userId: string, limit: number) {
  const usage = await getUserPortraitUsage(env, userId);
  if (usage.activeGenerating > 1) throw portraitBusy();
  if (usage.doneCount >= limit) throw userLimitError(limit);
  return usage.doneCount + 1;
}

export function quotaAfterDraw(
  previous: FreePortraitQuotaStatus,
  userUsed: number,
  daily: DailyCapStatus,
  portrait: PortraitRecord,
): FreePortraitQuotaStatus {
  const denial = availability(userUsed, previous.userLimit, daily);
  const portraits = [portrait, ...previous.portraits].slice(0, PORTRAIT_LIST_LIMIT);
  return {
    authenticated: true,
    isOwner: true,
    eligible: !denial,
    ineligibleReason: denial?.message,
    ...quotaFields(userUsed, previous.userLimit, daily, portraits),
  };
}
