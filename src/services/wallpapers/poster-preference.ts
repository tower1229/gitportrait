import type { PosterPreference, PrideMetricKey } from "@/shared/types/profile";

export const POSTER_PREF_PREFIX = "poster_pref:";

const WALLPAPER_ID_PATTERN = /^[a-z0-9]{3,64}$/;
export const ALLOWED_PRIDE_METRIC_KEYS = new Set<string>([
  "totalStars",
  "careerTotal",
  "careerCommits",
  "longestStreak",
  "accountYears",
  "totalForks",
  "peakDay",
  "careerPRs",
  "publicRepos",
  "followers",
]);

export interface PosterPreferenceInput {
  wallpaperId?: string | null;
  metrics?: unknown;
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
    const updatedAt =
      typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : 0;
    if (!wallpaperId && !metrics) return null;
    return { wallpaperId, metrics, updatedAt };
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

  const existing = await getPosterPreference(kv, username);
  const next: PosterPreference = {
    wallpaperId: wallpaperId === undefined ? (existing?.wallpaperId ?? null) : wallpaperId,
    metrics: metrics === undefined ? (existing?.metrics ?? null) : metrics,
    updatedAt: Date.now(),
  };

  await kv.put(getPosterPreferenceKey(username), JSON.stringify(next));
  return next;
}
