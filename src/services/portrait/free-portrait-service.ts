/**
 * Free Authenticated AI Movie Portrait Service (L3)
 *
 * Strictly guarded to protect author's image generation budget:
 * - Authenticated GitHub owner only (username must match session user)
 * - Anti-Sybil eligibility check (account >= 7 days old + non-empty activity)
 * - Per-user free quota (USER_PORTRAIT_LIMIT, default 2) backed by D1 reservation rows
 * - Global UTC daily hard cap (DAILY_PORTRAIT_LIMIT, default 40)
 * - Reuses existing ImageClientFactory (OpenRouter / AI Gateway) + R2 + D1 ai_portraits table
 */

import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type {
  FreePortraitQuotaStatus,
  PortraitRecord,
  ProfileDataResponse,
  SoulPalette,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { logWarn } from "@/api/utils/logger";
import { aiPortraits, users } from "../db/schema";
import {
  ImageClientFactory,
  ImageConfigFactory,
} from "./image-clients/image-factory";
import { ImageClientError } from "./image-clients/image-types";
import {
  detectSafeRasterImage,
  formatPortraitImageUrl,
} from "@/shared/utils/image-url";
import {
  checkPortraitAccountEligibility,
  consumeDailyGlobalCap,
  getDailyGlobalCapStatus,
  getGuardrailLimits,
  releaseDailyGlobalCap,
} from "../anti-abuse/guardrails";

export const PORTRAIT_GENERATION_LOCK_TTL_MS = 90_000;
const PORTRAIT_KV_LOCK_TTL_SECONDS = 90;
const IN_PROGRESS_PORTRAIT_STATUS = "generating_image" as const;

export type PortraitServiceErrorStatus = 400 | 403 | 409 | 429 | 503;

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

const PALETTE_LIGHTING: Record<SoulPalette, string> = {
  noir: "chiaroscuro silver-noir film lighting, deep obsidian shadows, cool tungsten rim light",
  amber: "warm amber cinematic key light, dark mahogany and bronze tones, golden dust motes",
  cobalt: "deep cobalt blue midnight studio atmosphere, crisp cyan edge glow, moody reflections",
  emerald: "muted emerald and dark slate cinematic palette, subtle phosphor green highlights",
  crimson: "velvet crimson and charcoal shadows, dramatic neon-noir contrast, refined editorial tone",
};

function buildCinematicPortraitPrompt(
  profile: ProfileDataResponse,
  soul: SoulPortraitResult
): string {
  const lighting = PALETTE_LIGHTING[soul.palette] || PALETTE_LIGHTING.noir;
  const primaryLang = profile.languages[0]?.name || "software";
  return [
    `Editorial 35mm cinema still portrait inspired by the mood and essence of "${soul.movieRole}" from ${soul.movieWork}.`,
    `Archetype vibe: ${soul.archetypeTitle}. Metaphor: ${soul.roleReason}`,
    `Visual atmosphere: ${lighting}.`,
    `Vertical 3:4 cinema poster composition with clean dark atmospheric negative space in the upper quarter for headroom, subject centered in the middle frame.`,
    `Subtle environmental storytelling hinting at a nocturnal craftsman working with ${primaryLang} architecture, translucent glass reflections, subtle analog grain, shallow depth of field, medium close-up composition.`,
    `High-fashion cinema poster aesthetic, museum-grade art direction, painterly realism.`,
    `STRICTLY NO text, NO letters, NO numbers, NO watermarks, NO logos, NO UI overlays anywhere in the image.`,
  ].join(" ");
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface UserPortraitUsage {
  totalUsed: number;
  doneCount: number;
  activeGenerating: number;
  winnerId: string | null;
}

async function getUserPortraitUsage(
  dbBinding: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<UserPortraitUsage> {
  const db = drizzle(dbBinding);
  const cutoff = nowMs - PORTRAIT_GENERATION_LOCK_TTL_MS;
  const row = await db
    .select({
      count: sql<number>`count(*)`,
      doneCount: sql<number>`coalesce(sum(case when ${aiPortraits.status} = 'done' then 1 else 0 end), 0)`,
      activeGenerating: sql<number>`coalesce(sum(case when ${aiPortraits.status} = 'generating_image' then 1 else 0 end), 0)`,
      winnerId: sql<string | null>`min(case when ${aiPortraits.status} = 'generating_image' then printf('%015d:%s', coalesce(${aiPortraits.imageGenerationStartedAt}, 0), ${aiPortraits.id}) end)`,
    })
    .from(aiPortraits)
    .where(
      and(
        eq(aiPortraits.userId, userId),
        or(
          eq(aiPortraits.status, "done"),
          and(
            eq(aiPortraits.status, IN_PROGRESS_PORTRAIT_STATUS),
            gte(aiPortraits.imageGenerationStartedAt, cutoff)
          )
        )
      )
    )
    .get();

  const totalUsed = Number(row?.count ?? 0);
  const activeGenerating = Number(row?.activeGenerating ?? 0);
  const doneCount =
    row?.doneCount !== undefined
      ? Number(row.doneCount)
      : Math.max(0, totalUsed - activeGenerating);
  const rawWinner = typeof row?.winnerId === "string" ? row.winnerId : null;
  const winnerId =
    rawWinner && rawWinner.includes(":")
      ? rawWinner.slice(rawWinner.indexOf(":") + 1)
      : rawWinner;

  return {
    totalUsed,
    doneCount,
    activeGenerating,
    winnerId,
  };
}

async function markPortraitReservationFailed(
  dbBinding: D1Database,
  portraitId: string,
  failedStage: "image" | "upload" | null,
  errorMessage: string
): Promise<void> {
  try {
    const db = drizzle(dbBinding);
    await db
      .update(aiPortraits)
      .set({
        status: "failed",
        failedStage,
        errorMessage: errorMessage.slice(0, 240),
        updatedAt: Date.now(),
      })
      .where(eq(aiPortraits.id, portraitId));
  } catch (error) {
    logWarn("portrait.reservation.mark_failed_error", {
      portraitId,
      failedStage,
      error,
    });
  }
}

export async function getPublicPortraitsByUsername(
  dbBinding: D1Database,
  username: string,
  limit = 10
): Promise<PortraitRecord[]> {
  const db = drizzle(dbBinding);
  const userRow = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .get();

  if (!userRow) return [];

  const query = db
    .select({
      id: aiPortraits.id,
      imageUrl: aiPortraits.imageUrl,
      tagline: aiPortraits.tagline,
      movieWork: aiPortraits.movieWork,
      movieRole: aiPortraits.movieRole,
      createdAt: aiPortraits.createdAt,
    })
    .from(aiPortraits)
    .where(
      and(eq(aiPortraits.userId, userRow.id), eq(aiPortraits.status, "done"))
    )
    .orderBy(desc(aiPortraits.createdAt))
    .limit(limit);

  const rawRows = (await query.all()) as
    | Array<{
        id: string;
        imageUrl: string | null;
        tagline?: string | null;
        movieWork: string | null;
        movieRole: string | null;
        createdAt: number;
      }>
    | {
        results?: Array<{
          id: string;
          imageUrl: string | null;
          tagline?: string | null;
          movieWork: string | null;
          movieRole: string | null;
          createdAt: number;
        }>;
      };

  const rows = Array.isArray(rawRows) ? rawRows : (rawRows?.results ?? []);
  const results: PortraitRecord[] = [];
  for (const portrait of rows) {
    if (!portrait?.imageUrl) continue;
    const formatted = formatPortraitImageUrl(portrait.imageUrl, portrait.id);
    if (!formatted) continue;
    const record: PortraitRecord = {
      id: portrait.id,
      imageUrl: formatted,
      movieWork: portrait.movieWork,
      movieRole: portrait.movieRole,
      createdAt: portrait.createdAt,
    };
    if (typeof portrait.tagline === "string" && portrait.tagline.trim()) {
      record.tagline = portrait.tagline;
    }
    results.push(record);
  }

  return results;
}

export async function getPublicLatestPortraitByUsername(
  dbBinding: D1Database,
  username: string
): Promise<PortraitRecord | null> {
  const list = await getPublicPortraitsByUsername(dbBinding, username, 1);
  return list[0] ?? null;
}

async function getFreePortraitQuotaStatusInternal(
  env: Bindings,
  profile: ProfileDataResponse,
  sessionUser: { id: string; username: string } | null
): Promise<{ status: FreePortraitQuotaStatus; activeGenerating: number }> {
  const limits = getGuardrailLimits(env);
  const daily = await getDailyGlobalCapStatus(env.KV, env, "portrait");
  const portraits = await getPublicPortraitsByUsername(
    env.DB,
    profile.identity.login
  );
  const latestPublic = portraits[0] ?? null;

  if (!sessionUser) {
    return {
      activeGenerating: 0,
      status: {
        authenticated: false,
        isOwner: false,
        eligible: false,
        ineligibleReason: "使用 GitHub 登录后即可为本人免费绘制电影肖像。",
        userUsed: 0,
        userLimit: limits.userPortraitLimit,
        userRemaining: limits.userPortraitLimit,
        dailyGlobalUsed: daily.used,
        dailyGlobalLimit: daily.limit,
        dailyGlobalRemaining: daily.remaining,
        latestPortrait: latestPublic,
        portraits,
      },
    };
  }

  const isOwner =
    sessionUser.username.toLowerCase() === profile.identity.login.toLowerCase();

  const usage = await getUserPortraitUsage(env.DB, sessionUser.id);
  const userUsed = usage.totalUsed;
  const userRemaining = Math.max(0, limits.userPortraitLimit - userUsed);

  let eligible = true;
  let ineligibleReason: string | undefined;

  if (!isOwner) {
    eligible = false;
    ineligibleReason = "仅限本人绘制自己的电影肖像。";
  } else if (usage.activeGenerating > 0) {
    eligible = false;
    ineligibleReason = "电影肖像正在绘制中，请稍候。";
  } else if (userRemaining <= 0) {
    eligible = false;
    ineligibleReason = `本账号的 ${limits.userPortraitLimit} 次免费绘制机会已用完。`;
  } else if (daily.exhausted) {
    eligible = false;
    ineligibleReason = "今日全站肖像名额已满，UTC 0 点恢复。";
  } else {
    const sybil = checkPortraitAccountEligibility(profile);
    if (!sybil.eligible) {
      eligible = false;
      ineligibleReason = sybil.reason;
    }
  }

  return {
    activeGenerating: usage.activeGenerating,
    status: {
      authenticated: true,
      isOwner,
      eligible,
      ineligibleReason,
      userUsed,
      userLimit: limits.userPortraitLimit,
      userRemaining,
      dailyGlobalUsed: daily.used,
      dailyGlobalLimit: daily.limit,
      dailyGlobalRemaining: daily.remaining,
      latestPortrait: latestPublic,
      portraits,
    },
  };
}

export async function getFreePortraitQuotaStatus(
  env: Bindings,
  profile: ProfileDataResponse,
  sessionUser: { id: string; username: string } | null
): Promise<FreePortraitQuotaStatus> {
  const { status } = await getFreePortraitQuotaStatusInternal(
    env,
    profile,
    sessionUser
  );
  return status;
}

export async function generateFreeOwnerPortrait(
  env: Bindings,
  profile: ProfileDataResponse,
  soul: SoulPortraitResult,
  sessionUser: { id: string; username: string }
): Promise<{
  id: string;
  imageUrl: string;
  tagline: string;
  movieWork: string;
  movieRole: string;
  createdAt: number;
  quota: FreePortraitQuotaStatus;
}> {
  const limits = getGuardrailLimits(env);
  const { status, activeGenerating } = await getFreePortraitQuotaStatusInternal(
    env,
    profile,
    sessionUser
  );
  if (!status.eligible) {
    const message =
      status.ineligibleReason || "当前账号暂不符合肖像绘制条件。";
    if (!status.isOwner) {
      throw new PortraitServiceError(message, 403, "NOT_OWNER");
    }
    if (activeGenerating > 0) {
      throw new PortraitServiceError(message, 409, "PORTRAIT_IN_PROGRESS");
    }
    if (status.userRemaining <= 0) {
      throw new PortraitServiceError(message, 429, "USER_QUOTA_EXHAUSTED");
    }
    if (status.dailyGlobalRemaining <= 0) {
      throw new PortraitServiceError(message, 429, "DAILY_CAP_EXHAUSTED");
    }
    throw new PortraitServiceError(message, 403, "ACCOUNT_INELIGIBLE");
  }

  if (!env.R2) {
    throw new PortraitServiceError("图像存储暂不可用", 503, "R2_UNAVAILABLE");
  }

  const lockKey = `portrait_draw_lock:${sessionUser.id}`;
  if (env.KV) {
    const existingLock = await env.KV.get(lockKey);
    if (existingLock) {
      throw new PortraitServiceError(
        "电影肖像正在绘制中，请稍候。",
        409,
        "PORTRAIT_IN_PROGRESS"
      );
    }
    try {
      await env.KV.put(lockKey, "1", {
        expirationTtl: PORTRAIT_KV_LOCK_TTL_SECONDS,
      });
    } catch (error) {
      logWarn("portrait.kv_lock.put_failed", { lockKey, error });
    }
  }

  const portraitId = crypto.randomUUID();
  const startedAt = Date.now();
  const db = drizzle(env.DB);
  let reserved = false;
  let dailyCapReserved = false;
  let stage: "image" | "upload" | null = "image";

  try {
    // D1-backed reservation prevents concurrent requests and KV eventual consistency races.
    await db.insert(aiPortraits).values({
      id: portraitId,
      userId: sessionUser.id,
      tagline: soul.tagline,
      movieWork: soul.movieWork,
      movieRole: soul.movieRole,
      imageUrl: null,
      locale: soul.locale,
      status: IN_PROGRESS_PORTRAIT_STATUS,
      imageGenerationStartedAt: startedAt,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
    reserved = true;

    const postUsage = await getUserPortraitUsage(env.DB, sessionUser.id, startedAt);
    if (
      postUsage.activeGenerating > 1 &&
      (!postUsage.winnerId || postUsage.winnerId !== portraitId)
    ) {
      reserved = false;
      await markPortraitReservationFailed(
        env.DB,
        portraitId,
        null,
        "Concurrent portrait generation rejected"
      );
      throw new PortraitServiceError(
        "电影肖像正在绘制中，请稍候。",
        409,
        "PORTRAIT_IN_PROGRESS"
      );
    }
    if (postUsage.doneCount + 1 > limits.userPortraitLimit) {
      reserved = false;
      await markPortraitReservationFailed(
        env.DB,
        portraitId,
        null,
        "Per-user portrait quota exhausted"
      );
      throw new PortraitServiceError(
        `本账号的 ${limits.userPortraitLimit} 次免费绘制机会已用完。`,
        429,
        "USER_QUOTA_EXHAUSTED"
      );
    }

    // Reserve global daily cap before calling paid upstream image models; rollback on failure.
    const preDaily = await getDailyGlobalCapStatus(env.KV, env, "portrait");
    if (preDaily.exhausted) {
      reserved = false;
      await markPortraitReservationFailed(
        env.DB,
        portraitId,
        null,
        "Global daily portrait cap exhausted"
      );
      throw new PortraitServiceError(
        "今日全站肖像名额已满，UTC 0 点恢复。",
        429,
        "DAILY_CAP_EXHAUSTED"
      );
    }
    await consumeDailyGlobalCap(env.KV, env, "portrait");
    dailyCapReserved = true;

    const imageConfig = ImageConfigFactory.createConfig(env);
    const prompt = buildCinematicPortraitPrompt(profile, soul);
    const generated = await ImageClientFactory.executeWithFallback(
      imageConfig,
      (client) =>
        client.generateImage({
          prompt,
          aspectRatio: "3:4",
        })
    );

    stage = "upload";
    const bytes = base64ToUint8Array(generated.base64);
    const detectedImage = detectSafeRasterImage(bytes);
    if (!detectedImage) {
      throw new ImageClientError(
        "Generated portrait payload is not a supported PNG, JPEG, or WebP image",
        imageConfig.image.provider,
        "unsupported_image_format",
        false
      );
    }
    const r2Key = `ai-portraits/${sessionUser.id}/${portraitId}.${detectedImage.ext}`;

    await env.R2.put(r2Key, bytes, {
      httpMetadata: {
        contentType: detectedImage.mimeType,
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        userId: sessionUser.id,
        username: profile.identity.login,
        movieRole: soul.movieRole,
      },
    });

    const completedAt = Date.now();
    await db
      .update(aiPortraits)
      .set({
        imageUrl: r2Key,
        status: "done",
        errorMessage: null,
        failedStage: null,
        updatedAt: completedAt,
      })
      .where(eq(aiPortraits.id, portraitId));
    reserved = false;
    dailyCapReserved = false;

    const updatedQuota = await getFreePortraitQuotaStatus(
      env,
      profile,
      sessionUser
    );
    const publicUrl = formatPortraitImageUrl(r2Key, portraitId)!;

    return {
      id: portraitId,
      imageUrl: publicUrl,
      tagline: soul.tagline,
      movieWork: soul.movieWork,
      movieRole: soul.movieRole,
      createdAt: completedAt,
      quota: updatedQuota,
    };
  } catch (error) {
    if (dailyCapReserved) {
      await releaseDailyGlobalCap(env.KV, env, "portrait");
    }
    if (reserved) {
      await markPortraitReservationFailed(
        env.DB,
        portraitId,
        stage,
        error instanceof Error ? error.message : String(error)
      );
    }
    throw error;
  } finally {
    if (env.KV) {
      try {
        await env.KV.delete(lockKey);
      } catch (error) {
        logWarn("portrait.kv_lock.delete_failed", { lockKey, error });
      }
    }
  }
}
