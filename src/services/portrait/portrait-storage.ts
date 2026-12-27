import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Bindings } from "@/shared/types/bindings";
import type { PortraitRecord } from "@/shared/types/profile";
import type { SoulCard } from "../soul/character-visual";
import { PENDING_FACE_REGIONS, portraitFaceData, portraitFaceFields } from "./portrait-face-regions";
import { logWarn } from "@/api/utils/logger";
import type { GenerationLock } from "../anti-abuse/generation-lock";
import { aiPortraits, aiGenerationLocks, users } from "../db/schema";
import { ImageClientError, type ImageProviderType } from "./image-clients/image-types";
import { detectSafeRasterImage, formatPortraitImageUrl } from "@/shared/utils/image-url";

export const PORTRAIT_LIST_LIMIT = 10;

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function startPortrait(dbBinding: D1Database, userId: string, soul: SoulCard) {
  const db = drizzle(dbBinding);
  const portraitId = crypto.randomUUID();
  const startedAt = Date.now();
  await db.insert(aiPortraits).values({
    id: portraitId,
    userId,
    tagline: soul.tagline,
    movieWork: soul.movieWork,
    movieRole: soul.movieRole,
    imageUrl: null,
    locale: soul.locale,
    status: "generating_image",
    imageGenerationStartedAt: startedAt,
    createdAt: startedAt,
    updatedAt: startedAt,
  });
  return { id: portraitId, createdAt: startedAt };
}

function activeReservation(id: string) {
  return and(eq(aiPortraits.id, id), eq(aiPortraits.status, "generating_image"));
}

export async function markPortraitReservationFailed(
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
      .where(activeReservation(portraitId));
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
  { limit = PORTRAIT_LIST_LIMIT, ownerId }: { limit?: number; ownerId?: string } = {},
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
      faceRegions: portraitFaceData,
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

  const rows = await query.all();
  const results: PortraitRecord[] = [];
  const isOwner = Boolean(ownerId) && ownerId === userRow.id;
  for (const portrait of rows) {
    if (!portrait?.imageUrl) continue;
    const formatted = formatPortraitImageUrl(portrait.imageUrl, portrait.id);
    if (!formatted) continue;
    const record: PortraitRecord = {
      id: portrait.id,
      imageUrl: formatted,
      ...portraitFaceFields(portrait.faceRegions, isOwner),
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

// R2.put has no cancellation API. A late write is never committed to D1 and
// the orphan scan handles it after the grace period.
async function uploadBeforeDeadline(upload: Promise<unknown>, remainingMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([upload, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Portrait upload timed out")), remainingMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export async function storePortrait(
  env: Bindings,
  { id: portraitId, createdAt }: { id: string; createdAt: number },
  lock: GenerationLock,
  user: { id: string; username: string },
  soul: SoulCard,
  base64: string,
  provider: ImageProviderType,
) {
  const bytes = base64ToUint8Array(base64);
  const detectedImage = detectSafeRasterImage(bytes);
  if (!detectedImage) {
    throw new ImageClientError(
      "Generated portrait payload is not a supported PNG, JPEG, or WebP image",
      provider,
      "unsupported_image_format",
      false
    );
  }
  const r2Key = `ai-portraits/${user.id}/${portraitId}.${detectedImage.ext}`;

  const remainingMs = lock.expiresAt - Date.now();
  if (remainingMs <= 0) throw new Error("Portrait lease expired");
  await uploadBeforeDeadline(env.R2.put(r2Key, bytes, {
    httpMetadata: {
      contentType: detectedImage.mimeType,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: {
      userId: user.id,
      username: user.username,
      movieRole: soul.movieRole,
    },
  }), remainingMs);

  const imageUrl = formatPortraitImageUrl(r2Key, portraitId);
  if (!imageUrl) throw new Error("Invalid portrait URL");
  const db = drizzle(env.DB);
  const completedAt = Date.now();
  const saved = await db
    .update(aiPortraits)
    .set({
      imageUrl: r2Key,
      faceRegions: PENDING_FACE_REGIONS,
      status: "done",
      errorMessage: null,
      failedStage: null,
      updatedAt: completedAt,
    })
    .where(and(
      activeReservation(portraitId),
      sql`EXISTS (SELECT 1 FROM ${aiGenerationLocks}
        WHERE resource = ${lock.resource} AND token = ${lock.token}
          AND expires_at > ${completedAt})`,
    ))
    .returning({ id: aiPortraits.id })
    .get();
  if (!saved) {
    // Zero updated rows is conclusive. On a transport error the commit may
    // have succeeded, so only the later reference-aware scan may delete.
    try {
      await env.R2.delete(r2Key);
    } catch (error) {
      logWarn("portrait.upload.cleanup_failed", { portraitId, error });
    }
    throw new Error("Portrait reservation no longer active");
  }

  return {
    id: portraitId,
    imageUrl,
    tagline: soul.tagline,
    movieWork: soul.movieWork,
    movieRole: soul.movieRole,
    createdAt,
  };
}
