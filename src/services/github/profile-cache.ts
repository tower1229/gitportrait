import { logWarn } from "@/api/utils/logger";
import type { KVNamespaceLike } from "@/shared/types/bindings";
import type { ProfileDataResponse } from "@/shared/types/profile";
import { formatPrideMetrics } from "./pride-metrics";
import { getBestDimension } from "./score";

export const PROFILE_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24h

export function getProfileCacheKey(
  username: string,
  includesPrivate: boolean,
  ownerUserId?: string
): string {
  // v4 public snapshots may have used owner OAuth even with private stats off.
  const normalized = username.toLowerCase();
  if (!includesPrivate) {
    return `profile_v5:pub:${normalized}`;
  }
  const scopedOwner = ownerUserId?.trim();
  return scopedOwner
    ? `profile_v5:priv:${scopedOwner}:${normalized}`
    : `profile_v4:priv:${normalized}`;
}

export async function getCachedProfile(
  kv: KVNamespaceLike | undefined,
  username: string,
  includesPrivate: boolean,
  ownerUserId?: string
): Promise<ProfileDataResponse | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(
      getProfileCacheKey(username, includesPrivate, ownerUserId)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileDataResponse;
    // Reject both private data under public keys and old PAT fallbacks under owner keys.
    if (parsed.meta?.includesPrivate !== includesPrivate) return null;
    // 复用旧版 24 小时数据缓存，仅重建展示字段，避免再次请求 GitHub。
    if (parsed.rhythm && "rhythmTypeEn" in parsed.rhythm) {
      delete parsed.rhythm.rhythmTypeEn;
      if ("influenceArchetypeEn" in parsed.stats) {
        delete parsed.stats.influenceArchetypeEn;
      }
      parsed.scores.bestDimension = getBestDimension(parsed.scores).label;
      parsed.prideMetrics = formatPrideMetrics(parsed.prideMetrics, parsed);
    }
    return {
      ...parsed,
      meta: { ...parsed.meta, cached: true },
    };
  } catch {
    logWarn("github.profile_cache.read_failed", { includesPrivate });
    return null;
  }
}

export async function cacheProfile(
  kv: KVNamespaceLike | undefined,
  username: string,
  profile: ProfileDataResponse,
  requestedPrivate: boolean,
  ownerUserId?: string,
) {
  // A degraded response is usable for this request only. Leave the last good
  // owner snapshot untouched and retry OAuth on the next cold lookup.
  if (!kv || profile.meta.includesPrivate !== requestedPrivate) return;
  const key = getProfileCacheKey(username, requestedPrivate, ownerUserId);
  try {
    await kv.put(key, JSON.stringify(profile), { expirationTtl: PROFILE_CACHE_TTL_SECONDS });
  } catch {
    logWarn("github.profile_cache.write_failed", { requestedPrivate });
  }
}
