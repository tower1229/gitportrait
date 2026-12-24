/**
 * Free Authenticated AI Movie Portrait Service (L3)
 *
 * Strictly guarded to protect author's image generation budget:
 * - Authenticated GitHub owner only (username must match session user)
 * - Anti-Sybil eligibility check (account >= 7 days old + non-empty activity)
 * - Per-user free quota (USER_PORTRAIT_LIMIT, default 2)
 * - Global UTC daily hard cap (DAILY_PORTRAIT_LIMIT, default 40)
 * - Reuses existing ImageClientFactory (OpenRouter / AI Gateway) + R2 + D1 ai_portraits table
 */

import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type {
  FreePortraitQuotaStatus,
  ProfileDataResponse,
  SoulPalette,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { aiPortraits, users } from "../db/schema";
import {
  ImageClientFactory,
  ImageConfigFactory,
} from "./image-clients/image-factory";
import { formatPortraitImageUrl } from "@/shared/utils/image-url";
import {
  checkPortraitAccountEligibility,
  consumeDailyGlobalCap,
  getDailyGlobalCapStatus,
  getGuardrailLimits,
} from "../anti-abuse/guardrails";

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

export async function getPublicLatestPortraitByUsername(
  dbBinding: D1Database,
  username: string
): Promise<{
  id: string;
  imageUrl: string;
  movieWork: string | null;
  movieRole: string | null;
  createdAt: number;
} | null> {
  const db = drizzle(dbBinding);
  const userRow = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .get();

  if (!userRow) return null;

  const portrait = await db
    .select({
      id: aiPortraits.id,
      imageUrl: aiPortraits.imageUrl,
      movieWork: aiPortraits.movieWork,
      movieRole: aiPortraits.movieRole,
      createdAt: aiPortraits.createdAt,
    })
    .from(aiPortraits)
    .where(
      and(eq(aiPortraits.userId, userRow.id), eq(aiPortraits.status, "done"))
    )
    .orderBy(desc(aiPortraits.createdAt))
    .limit(1)
    .get();

  if (!portrait?.imageUrl) return null;
  const formatted = formatPortraitImageUrl(portrait.imageUrl, portrait.id);
  if (!formatted) return null;

  return {
    id: portrait.id,
    imageUrl: formatted,
    movieWork: portrait.movieWork,
    movieRole: portrait.movieRole,
    createdAt: portrait.createdAt,
  };
}

export async function getFreePortraitQuotaStatus(
  env: Bindings,
  profile: ProfileDataResponse,
  sessionUser: { id: string; username: string } | null
): Promise<FreePortraitQuotaStatus> {
  const limits = getGuardrailLimits(env);
  const daily = await getDailyGlobalCapStatus(env.KV, env, "portrait");
  const latestPublic = await getPublicLatestPortraitByUsername(
    env.DB,
    profile.identity.login
  );

  if (!sessionUser) {
    return {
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
    };
  }

  const isOwner =
    sessionUser.username.toLowerCase() === profile.identity.login.toLowerCase();

  const db = drizzle(env.DB);
  const countRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(aiPortraits)
    .where(
      and(
        eq(aiPortraits.userId, sessionUser.id),
        eq(aiPortraits.status, "done")
      )
    )
    .get();

  const userUsed = Number(countRow?.count ?? 0);
  const userRemaining = Math.max(0, limits.userPortraitLimit - userUsed);

  let eligible = true;
  let ineligibleReason: string | undefined;

  if (!isOwner) {
    eligible = false;
    ineligibleReason =
      "仅限本人绘制自己的电影肖像。";
  } else if (userRemaining <= 0) {
    eligible = false;
    ineligibleReason = `本账号的 ${limits.userPortraitLimit} 次免费绘制机会已用完。`;
  } else if (daily.exhausted) {
    eligible = false;
    ineligibleReason =
      "今日全站肖像名额已满，UTC 0 点恢复。";
  } else {
    const sybil = checkPortraitAccountEligibility(profile);
    if (!sybil.eligible) {
      eligible = false;
      ineligibleReason = sybil.reason;
    }
  }

  return {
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
  };
}

export async function generateFreeOwnerPortrait(
  env: Bindings,
  profile: ProfileDataResponse,
  soul: SoulPortraitResult,
  sessionUser: { id: string; username: string }
): Promise<{
  id: string;
  imageUrl: string;
  movieWork: string;
  movieRole: string;
  createdAt: number;
  quota: FreePortraitQuotaStatus;
}> {
  const status = await getFreePortraitQuotaStatus(env, profile, sessionUser);
  if (!status.eligible) {
    const message =
      status.ineligibleReason || "当前账号暂不符合肖像绘制条件。";
    if (!status.isOwner) {
      throw new PortraitServiceError(message, 403, "NOT_OWNER");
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
    await env.KV.put(lockKey, "1", { expirationTtl: 90 });
  }

  try {
    const imageConfig = ImageConfigFactory.createConfig(env);
    const prompt = buildCinematicPortraitPrompt(profile, soul);
    const generated = await ImageClientFactory.executeWithFallback(
      imageConfig,
      (client) =>
        client.generateImage({
          prompt,
          aspectRatio: "1:1",
        })
    );

    const portraitId = crypto.randomUUID();
    const ext = generated.mimeType.includes("jpeg") ? "jpg" : "png";
    const r2Key = `ai-portraits/${sessionUser.id}/${portraitId}.${ext}`;
    const bytes = base64ToUint8Array(generated.base64);

    await env.R2.put(r2Key, bytes, {
      httpMetadata: {
        contentType: generated.mimeType || "image/png",
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        userId: sessionUser.id,
        username: profile.identity.login,
        movieRole: soul.movieRole,
      },
    });

    const now = Date.now();
    const db = drizzle(env.DB);
    await db.insert(aiPortraits).values({
      id: portraitId,
      userId: sessionUser.id,
      tagline: soul.tagline,
      movieWork: soul.movieWork,
      movieRole: soul.movieRole,
      imageUrl: r2Key,
      locale: soul.locale,
      status: "done",
      createdAt: now,
      updatedAt: now,
    });

    await consumeDailyGlobalCap(env.KV, env, "portrait");

    const updatedQuota = await getFreePortraitQuotaStatus(
      env,
      profile,
      sessionUser
    );
    const publicUrl = formatPortraitImageUrl(r2Key, portraitId)!;

    return {
      id: portraitId,
      imageUrl: publicUrl,
      movieWork: soul.movieWork,
      movieRole: soul.movieRole,
      createdAt: now,
      quota: updatedQuota,
    };
  } finally {
    if (env.KV) {
      try {
        await env.KV.delete(lockKey);
      } catch {
        // Non-fatal
      }
    }
  }
}
