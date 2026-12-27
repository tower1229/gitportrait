import type { KVNamespaceLike } from "@/shared/types/bindings";
import type { SoulPortraitResult } from "@/shared/types/profile";
import { normalizeVisualProfile, type SoulCard } from "./character-visual";
import type { GenerationLock } from "../anti-abuse/generation-lock";
import { logWarn } from "@/api/utils/logger";

const SOUL_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

// Skip v7/v6 narratives generated under legacy prompts.
export function getSoulCacheKey(username: string, _locale = "zh"): string {
  return `soul_v8:zh:${username.toLowerCase()}`;
}

export function publicReading({ visualProfile: _visual, ...reading }: SoulCard): SoulPortraitResult {
  return reading;
}

export async function getCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  username: string,
  locale = "zh",
  usage: "public" | "portrait" = "public"
): Promise<SoulCard | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(getSoulCacheKey(username, locale));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SoulCard;
    if (parsed.locale !== "zh") return null;
    const reading = { ...publicReading(parsed), cached: true };
    const visualProfile = usage === "portrait" && normalizeVisualProfile(parsed.visualProfile);
    return visualProfile ? { ...reading, visualProfile } : reading;
  } catch (error) {
    logWarn("soul.cache.read_failed", { error });
    return null;
  }
}

export async function saveCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  result: SoulCard
): Promise<void> {
  if (!kv || result.locale !== "zh") return;
  try {
    await kv.put(
      getSoulCacheKey(result.username, result.locale),
      JSON.stringify({ ...result, cached: false }),
      { expirationTtl: SOUL_CACHE_TTL_SECONDS }
    );
  } catch (error) {
    logWarn("soul.cache.write_failed", { error });
  }
}

// Cover cross-node KV propagation. A completion marker contains no card or
// private visual data, and is distinct from the in-flight generation lease.
const PROPAGATION_WINDOW_MS = 120_000;

export async function recentlyCompleted(db: D1Database, username: string) {
  return db.prepare("SELECT 1 FROM ai_generation_locks WHERE resource = ? AND expires_at > ?")
    .bind(getSoulCacheKey(username), Date.now()).first();
}

export async function markCompleted(db: D1Database, username: string, lock: GenerationLock) {
  const now = Date.now();
  const saved = await db.prepare(`
    INSERT INTO ai_generation_locks (resource, token, expires_at)
    SELECT ?, token, ? FROM ai_generation_locks
      WHERE resource = ? AND token = ? AND expires_at > ?
    ON CONFLICT(resource) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
    RETURNING resource
  `).bind(getSoulCacheKey(username), now + PROPAGATION_WINDOW_MS, lock.resource, lock.token, now).first();
  if (!saved) throw new Error("Soul generation lease expired");
}
