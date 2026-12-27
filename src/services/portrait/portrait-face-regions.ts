import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { normalizeFaceRegions, type FaceRegion } from "@/shared/portrait-faces";
import type { PortraitRecord } from "@/shared/types/profile";
import { aiPortraits } from "../db/schema";

// Only a freshly completed draw is eligible for one recovery. NULL also
// covers legacy rows, so never infer an interrupted draw from NULL alone.
export const PENDING_FACE_REGIONS = JSON.stringify({ pending: true });

// Use the same canonical JSON for display and conditional writes. Invalid
// data can be ignored on reads but must never behave like a writable NULL.
export const portraitFaceData = sql<string | null>`CASE WHEN json_valid(${aiPortraits.faceRegions})
  THEN json(${aiPortraits.faceRegions}) END`;

const pending = eq(portraitFaceData, PENDING_FACE_REGIONS);

function readFaceRegions(raw: string | null): FaceRegion[] | null {
  if (!raw || raw === PENDING_FACE_REGIONS) return null;
  try {
    return normalizeFaceRegions(JSON.parse(raw));
  } catch {
    // Optional composition data must never prevent a profile from loading.
    return null;
  }
}

export function portraitFaceFields(
  data: string | null, isOwner: boolean,
): Pick<PortraitRecord, "faceRegions" | "faceRetryPending"> {
  if (data === PENDING_FACE_REGIONS) return isOwner ? { faceRetryPending: true } : {};
  const faceRegions = readFaceRegions(data);
  return faceRegions ? { faceRegions } : {};
}

function ownedPortrait(userId: string, portraitId: string) {
  return and(
    eq(aiPortraits.id, portraitId),
    eq(aiPortraits.userId, userId),
    eq(aiPortraits.status, "done"),
    isNotNull(aiPortraits.imageUrl),
    ne(aiPortraits.imageUrl, ""),
  );
}

export async function claimPortraitFaceRetry(binding: D1Database, userId: string, portraitId: string) {
  const db = drizzle(binding);
  const owned = ownedPortrait(userId, portraitId);
  // A concurrent tab or device may already have saved the result. Only the
  // winner may load the model, and even an interrupted retry cannot loop.
  const claimed = await db.update(aiPortraits)
    .set({ faceRegions: null })
    .where(and(owned, pending))
    .returning({ id: aiPortraits.id })
    .get();
  if (claimed) return { claimed: true };
  const previous = await db.select({ faceRegions: portraitFaceData })
    .from(aiPortraits).where(owned).get();
  if (!previous) return null;
  return { claimed: false, faceRegions: readFaceRegions(previous.faceRegions) };
}

export async function savePortraitFaceRegions(
  binding: D1Database,
  userId: string,
  portraitId: string,
  regions: FaceRegion[],
): Promise<FaceRegion[] | null> {
  const db = drizzle(binding);
  const owned = ownedPortrait(userId, portraitId);
  // Check ownership and reserve the only write atomically, including for [].
  const saved = await db.update(aiPortraits)
    .set({ faceRegions: JSON.stringify(regions) })
    .where(and(owned, or(isNull(aiPortraits.faceRegions), pending)))
    .returning({ id: aiPortraits.id })
    .get();
  if (saved) return regions;

  // A retried upload should receive the original framing without changing it.
  const previous = await db.select({ faceRegions: portraitFaceData })
    .from(aiPortraits).where(owned).get();
  return previous ? readFaceRegions(previous.faceRegions) : null;
}
