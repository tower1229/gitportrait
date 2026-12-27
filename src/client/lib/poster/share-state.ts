import {
  PORTRAIT_ID_PATTERN,
  WALLPAPER_ID_PATTERN,
  type PosterAvatarMode,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type {
  PortraitRecord,
  PosterPreference,
  PrideMetricItem,
  PrideMetricKey,
} from "@/shared/types/profile";

export const WALLPAPER_PARAM = "w";
export const METRICS_PARAM = "m";
export const BACKGROUND_MODE_PARAM = "bg";
export const PORTRAIT_PARAM = "p";
export const AVATAR_MODE_PARAM = "av";

export function parseWallpaperParam(search: string): string | undefined {
  const raw = new URLSearchParams(search).get(WALLPAPER_PARAM);
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  return WALLPAPER_ID_PATTERN.test(normalized) ? normalized : undefined;
}

export function parseBackgroundModeParam(
  search: string,
): PosterBackgroundMode | undefined {
  const raw = new URLSearchParams(search).get(BACKGROUND_MODE_PARAM);
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  return normalized === "portrait" || normalized === "wallpaper"
    ? normalized
    : undefined;
}

export function parsePortraitParam(search: string): string | undefined {
  const raw = new URLSearchParams(search).get(PORTRAIT_PARAM);
  if (!raw) return undefined;
  const normalized = raw.trim();
  return PORTRAIT_ID_PATTERN.test(normalized) ? normalized : undefined;
}

export function parseAvatarModeParam(
  search: string,
): PosterAvatarMode | undefined {
  const raw = new URLSearchParams(search).get(AVATAR_MODE_PARAM);
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  return normalized === "portrait" || normalized === "github"
    ? normalized
    : undefined;
}

export function parseMetricsParam(
  search: string,
  available: Pick<PrideMetricItem, "key">[],
  fallback: PrideMetricKey[],
): PrideMetricKey[] {
  const raw = new URLSearchParams(search).get(METRICS_PARAM);
  if (!raw) return [...fallback];
  const allowed = new Set<string>(available.map((item) => item.key));
  const picked: PrideMetricKey[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const key = part.trim();
    if (!key || !allowed.has(key) || seen.has(key)) return [...fallback];
    seen.add(key);
    picked.push(key as PrideMetricKey);
  }
  return picked.length === 4 ? picked : [...fallback];
}

export function isDefaultMetrics(
  metrics: PrideMetricKey[],
  defaults: PrideMetricKey[],
): boolean {
  return (
    metrics.length === defaults.length &&
    metrics.every((key, index) => key === defaults[index])
  );
}

export interface ShareUrlInput {
  origin: string;
  login: string;
  wallpaperId?: string | null;
  metrics: PrideMetricKey[];
  backgroundMode?: PosterBackgroundMode;
  portraitId?: string | null;
  avatarMode?: PosterAvatarMode;
}

export function buildShareUrl({
  origin,
  login,
  wallpaperId,
  metrics,
  backgroundMode = "wallpaper",
  portraitId,
  avatarMode = "github",
}: ShareUrlInput): string {
  const url = new URL(`/p/${encodeURIComponent(login)}`, origin);
  const validPortraitId =
    portraitId && PORTRAIT_ID_PATTERN.test(portraitId.trim())
      ? portraitId.trim()
      : undefined;

  if (backgroundMode === "portrait") {
    url.searchParams.set(BACKGROUND_MODE_PARAM, "portrait");
    if (validPortraitId) {
      url.searchParams.set(PORTRAIT_PARAM, validPortraitId);
    }
  } else {
    if (wallpaperId) {
      const normalized = wallpaperId.trim().toLowerCase();
      if (WALLPAPER_ID_PATTERN.test(normalized)) {
        url.searchParams.set(WALLPAPER_PARAM, normalized);
      }
    }
    if (!url.searchParams.has(WALLPAPER_PARAM)) {
      url.searchParams.set(BACKGROUND_MODE_PARAM, "wallpaper");
    }
    if (avatarMode === "portrait" && validPortraitId) {
      url.searchParams.set(PORTRAIT_PARAM, validPortraitId);
    }
  }

  // Old bare URLs still inherit preferences. New links pin even default selections.
  url.searchParams.set(AVATAR_MODE_PARAM, avatarMode);
  if (metrics.length === 4) {
    url.searchParams.set(METRICS_PARAM, metrics.join(","));
  }
  return url.href;
}

export function syncShareUrl(
  nextHref: string,
  win: Pick<Window, "location" | "history"> | undefined =
    typeof window === "undefined" ? undefined : window,
): void {
  if (!win) return;
  const next = new URL(nextHref, win.location.origin);
  const currentPathAndSearch = win.location.pathname + win.location.search;
  const nextPathAndSearch = next.pathname + next.search;
  if (currentPathAndSearch === nextPathAndSearch) return;
  win.history.replaceState(
    win.history.state,
    "",
    nextPathAndSearch + win.location.hash,
  );
}

export interface LocalPosterPreference {
  wallpaperId: string | null;
  metrics: PrideMetricKey[] | null;
  backgroundMode?: PosterBackgroundMode | null;
  portraitId?: string | null;
  avatarMode?: PosterAvatarMode | null;
  updatedAt: number;
}

const LOCAL_PREF_PREFIX = "gp:poster-pref:";

function localPrefKey(login: string): string {
  return `${LOCAL_PREF_PREFIX}${login.trim().toLowerCase()}`;
}

function getDefaultStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

// Independent of edits: a visitor can customize somebody else's poster.
const generatedKey = (login: string) => "gp:poster-generated:" + login.trim().toLowerCase();

export function recordOwnerPoster(login: string, storage: Pick<Storage, "setItem"> | undefined = getDefaultStorage()) {
  try {
    if (!storage || !login.trim()) return false;
    storage.setItem(generatedKey(login), "1");
    return true;
  } catch {
    // Storage can be denied. The current session still has its owner card.
    return false;
  }
}

export function hasOwnerPoster(login: string, storage: Pick<Storage, "getItem"> | undefined = getDefaultStorage()) {
  try {
    return storage?.getItem(generatedKey(login)) === "1";
  } catch {
    return false;
  }
}

export function readLocalPosterPreference(
  login: string,
  storage: Pick<Storage, "getItem"> | undefined = getDefaultStorage(),
): LocalPosterPreference | null {
  if (!storage || !login.trim()) return null;
  try {
    const raw = storage.getItem(localPrefKey(login));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const wallpaperId =
      typeof parsed.wallpaperId === "string" &&
      WALLPAPER_ID_PATTERN.test(parsed.wallpaperId.trim().toLowerCase())
        ? parsed.wallpaperId.trim().toLowerCase()
        : null;
    const metrics = Array.isArray(parsed.metrics) && parsed.metrics.length === 4
      ? (parsed.metrics.filter((k): k is PrideMetricKey => typeof k === "string"))
      : null;
    const validMetrics = metrics && metrics.length === 4 ? metrics : null;
    const backgroundMode =
      parsed.backgroundMode === "portrait" || parsed.backgroundMode === "wallpaper"
        ? parsed.backgroundMode
        : null;
    const portraitId =
      typeof parsed.portraitId === "string" &&
      PORTRAIT_ID_PATTERN.test(parsed.portraitId.trim())
        ? parsed.portraitId.trim()
        : null;
    const avatarMode =
      parsed.avatarMode === "portrait" || parsed.avatarMode === "github"
        ? parsed.avatarMode
        : null;
    const updatedAt = typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0;
    if (!wallpaperId && !validMetrics && !backgroundMode && !portraitId && !avatarMode) {
      return null;
    }
    const result: LocalPosterPreference = {
      wallpaperId,
      metrics: validMetrics,
      updatedAt,
    };
    if (backgroundMode) result.backgroundMode = backgroundMode;
    if (portraitId) result.portraitId = portraitId;
    if (avatarMode) result.avatarMode = avatarMode;
    return result;
  } catch {
    return null;
  }
}

export function writeLocalPosterPreference(
  login: string,
  pref: {
    wallpaperId: string | null;
    metrics: PrideMetricKey[] | null;
    backgroundMode?: PosterBackgroundMode | null;
    portraitId?: string | null;
    avatarMode?: PosterAvatarMode | null;
  },
  storage: Pick<Storage, "setItem"> | undefined = getDefaultStorage(),
): void {
  if (!storage || !login.trim()) return;
  try {
    const wallpaperId =
      pref.wallpaperId && WALLPAPER_ID_PATTERN.test(pref.wallpaperId.trim().toLowerCase())
        ? pref.wallpaperId.trim().toLowerCase()
        : null;
    const metrics = pref.metrics && pref.metrics.length === 4 ? pref.metrics : null;
    const backgroundMode =
      pref.backgroundMode === "portrait" || pref.backgroundMode === "wallpaper"
        ? pref.backgroundMode
        : null;
    const portraitId =
      pref.portraitId && PORTRAIT_ID_PATTERN.test(pref.portraitId.trim())
        ? pref.portraitId.trim()
        : null;
    const avatarMode =
      pref.avatarMode === "portrait" || pref.avatarMode === "github"
        ? pref.avatarMode
        : null;
    const payload: LocalPosterPreference = {
      wallpaperId,
      metrics,
      updatedAt: Date.now(),
    };
    if (backgroundMode) payload.backgroundMode = backgroundMode;
    if (portraitId) payload.portraitId = portraitId;
    if (avatarMode) payload.avatarMode = avatarMode;
    storage.setItem(localPrefKey(login), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function validateMetricList(
  candidate: readonly string[] | null | undefined,
  available: Pick<PrideMetricItem, "key">[],
): PrideMetricKey[] | null {
  if (!candidate || candidate.length !== 4) return null;
  const allowed = new Set<string>(available.map((item) => item.key));
  const seen = new Set<string>();
  const picked: PrideMetricKey[] = [];
  for (const key of candidate) {
    if (!allowed.has(key) || seen.has(key)) return null;
    seen.add(key);
    picked.push(key as PrideMetricKey);
  }
  return picked.length === 4 ? picked : null;
}

export function resolveInitialMetrics({
  search,
  cloudMetrics,
  localMetrics,
  available,
  defaults,
}: {
  search: string;
  cloudMetrics?: PrideMetricKey[] | null;
  localMetrics?: PrideMetricKey[] | null;
  available: Pick<PrideMetricItem, "key">[];
  defaults: PrideMetricKey[];
}): PrideMetricKey[] {
  const rawUrl = new URLSearchParams(search).get(METRICS_PARAM);
  if (rawUrl) {
    const fromUrl = validateMetricList(
      rawUrl.split(",").map((s) => s.trim()),
      available,
    );
    if (fromUrl) return fromUrl;
  }
  const fromCloud = validateMetricList(cloudMetrics, available);
  if (fromCloud) return fromCloud;
  const fromLocal = validateMetricList(localMetrics, available);
  if (fromLocal) return fromLocal;
  return [...defaults];
}

export function resolveInitialPosterDisplay({
  search,
  cloudPref,
  localPref,
  portraits,
}: {
  search: string;
  cloudPref?: PosterPreference | null;
  localPref?: LocalPosterPreference | null;
  portraits: Pick<PortraitRecord, "id">[];
}): {
  backgroundMode: PosterBackgroundMode;
  selectedPortraitId: string | null;
  avatarMode: PosterAvatarMode;
} {
  if (!portraits.length) {
    return {
      backgroundMode: "wallpaper",
      selectedPortraitId: null,
      avatarMode: "github",
    };
  }

  const availableIds = new Set(portraits.map((item) => item.id));
  const urlPortraitId = parsePortraitParam(search);
  const cloudPortraitId = cloudPref?.portraitId ?? undefined;
  const localPortraitId = localPref?.portraitId ?? undefined;

  const selectedPortraitId =
    (urlPortraitId && availableIds.has(urlPortraitId) ? urlPortraitId : undefined) ??
    (cloudPortraitId && availableIds.has(cloudPortraitId) ? cloudPortraitId : undefined) ??
    (localPortraitId && availableIds.has(localPortraitId) ? localPortraitId : undefined) ??
    portraits[0].id;

  const urlBg = parseBackgroundModeParam(search);
  const urlWallpaper = parseWallpaperParam(search);
  const backgroundMode: PosterBackgroundMode =
    urlBg === "portrait"
      ? "portrait"
      : urlBg === "wallpaper" || urlWallpaper
        ? "wallpaper"
        : (cloudPref?.backgroundMode ?? localPref?.backgroundMode ?? "portrait");

  const urlAvatar = parseAvatarModeParam(search);
  const avatarMode: PosterAvatarMode =
    urlAvatar ?? cloudPref?.avatarMode ?? localPref?.avatarMode ?? "github";

  return { backgroundMode, selectedPortraitId, avatarMode };
}
