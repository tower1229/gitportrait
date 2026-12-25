import {
  ALLOWED_PRIDE_METRIC_KEYS,
  PORTRAIT_ID_PATTERN,
  WALLPAPER_ID_PATTERN,
  type PosterAvatarMode,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type { PosterPreference, PrideMetricKey } from "@/shared/types/profile";

export { ALLOWED_PRIDE_METRIC_KEYS };

export const POSTER_PREF_PREFIX = "poster_pref:";

export interface PosterPreferenceInput {
  wallpaperId?: string | null;
  metrics?: unknown;
  backgroundMode?: unknown;
  portraitId?: unknown;
  avatarMode?: unknown;
}

export function getPosterPreferenceKey(username: string): string {
  return `${POSTER_PREF_PREFIX}${username.trim().toLowerCase()}`;
}

export function normalizeWallpaperId(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  return WALLPAPER_ID_PATTERN.test(normalized) ? normalized : undefined;
}

export function normalizeMetrics(raw: unknown): PrideMetricKey[] | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const seen = new Set<string>();
  const picked: PrideMetricKey[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ALLOWED_PRIDE_METRIC_KEYS.has(item) || seen.has(item)) {
      return undefined;
    }
    seen.add(item);
    picked.push(item as PrideMetricKey);
  }
  return picked;
}

export function normalizeBackgroundMode(
  raw: unknown,
): PosterBackgroundMode | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (raw === "wallpaper" || raw === "portrait") return raw;
  return undefined;
}

export function normalizePortraitId(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim();
  return PORTRAIT_ID_PATTERN.test(normalized) ? normalized : undefined;
}

export function normalizeAvatarMode(
  raw: unknown,
): PosterAvatarMode | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (raw === "github" || raw === "portrait") return raw;
  return undefined;
}

export class PosterPreferenceError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 401 | 403 = 400,
  ) {
    super(message);
    this.name = "PosterPreferenceError";
  }
}

export async function getPosterPreference(
  kv: KVNamespace | undefined,
  username: string,
): Promise<PosterPreference | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(getPosterPreferenceKey(username), "text");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const wallpaperId = normalizeWallpaperId(parsed.wallpaperId) ?? null;
    const metrics = normalizeMetrics(parsed.metrics) ?? null;
    const backgroundMode = normalizeBackgroundMode(parsed.backgroundMode) ?? null;
    const portraitId = normalizePortraitId(parsed.portraitId) ?? null;
    const avatarMode = normalizeAvatarMode(parsed.avatarMode) ?? null;
    const updatedAt =
      typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : 0;
    if (!wallpaperId && !metrics && !backgroundMode && !portraitId && !avatarMode) {
      return null;
    }
    const result: PosterPreference = { wallpaperId, metrics, updatedAt };
    if (backgroundMode) result.backgroundMode = backgroundMode;
    if (portraitId) result.portraitId = portraitId;
    if (avatarMode) result.avatarMode = avatarMode;
    return result;
  } catch {
    return null;
  }
}

export async function savePosterPreference(
  kv: KVNamespace,
  username: string,
  input: PosterPreferenceInput,
): Promise<PosterPreference> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new PosterPreferenceError("请求体必须是 JSON 对象", 400);
  }

  let wallpaperId: string | null | undefined;
  if (input.wallpaperId !== undefined) {
    wallpaperId = normalizeWallpaperId(input.wallpaperId);
    if (wallpaperId === undefined) {
      throw new PosterPreferenceError("wallpaperId 格式无效", 400);
    }
  }

  let metrics: PrideMetricKey[] | null | undefined;
  if (input.metrics !== undefined) {
    metrics = normalizeMetrics(input.metrics);
    if (metrics === undefined) {
      throw new PosterPreferenceError("metrics 必须是 4 个不重复的合法指标键", 400);
    }
  }

  let backgroundMode: PosterBackgroundMode | null | undefined;
  if (input.backgroundMode !== undefined) {
    backgroundMode = normalizeBackgroundMode(input.backgroundMode);
    if (backgroundMode === undefined) {
      throw new PosterPreferenceError("backgroundMode 格式无效", 400);
    }
  }

  let portraitId: string | null | undefined;
  if (input.portraitId !== undefined) {
    portraitId = normalizePortraitId(input.portraitId);
    if (portraitId === undefined) {
      throw new PosterPreferenceError("portraitId 格式无效", 400);
    }
  }

  let avatarMode: PosterAvatarMode | null | undefined;
  if (input.avatarMode !== undefined) {
    avatarMode = normalizeAvatarMode(input.avatarMode);
    if (avatarMode === undefined) {
      throw new PosterPreferenceError("avatarMode 格式无效", 400);
    }
  }

  const existing = await getPosterPreference(kv, username);
  const nextBackgroundMode =
    backgroundMode === undefined
      ? (existing?.backgroundMode ?? null)
      : backgroundMode;
  const nextPortraitId =
    portraitId === undefined ? (existing?.portraitId ?? null) : portraitId;
  const nextAvatarMode =
    avatarMode === undefined ? (existing?.avatarMode ?? null) : avatarMode;

  const next: PosterPreference = {
    wallpaperId: wallpaperId === undefined ? (existing?.wallpaperId ?? null) : wallpaperId,
    metrics: metrics === undefined ? (existing?.metrics ?? null) : metrics,
    updatedAt: Date.now(),
  };
  if (nextBackgroundMode) next.backgroundMode = nextBackgroundMode;
  if (nextPortraitId) next.portraitId = nextPortraitId;
  if (nextAvatarMode) next.avatarMode = nextAvatarMode;

  await kv.put(getPosterPreferenceKey(username), JSON.stringify(next));
  return next;
}
