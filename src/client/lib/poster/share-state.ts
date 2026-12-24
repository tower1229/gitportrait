import type { PrideMetricItem, PrideMetricKey } from "@/shared/types/profile";

export const WALLPAPER_PARAM = "w";
export const METRICS_PARAM = "m";

const WALLPAPER_ID_PATTERN = /^[a-z0-9]{3,64}$/;

export function parseWallpaperParam(search: string): string | undefined {
  const raw = new URLSearchParams(search).get(WALLPAPER_PARAM);
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  return WALLPAPER_ID_PATTERN.test(normalized) ? normalized : undefined;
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
  defaultMetrics: PrideMetricKey[];
}

export function buildShareUrl({
  origin,
  login,
  wallpaperId,
  metrics,
  defaultMetrics,
}: ShareUrlInput): string {
  const url = new URL(`/p/${encodeURIComponent(login)}`, origin);
  if (wallpaperId) {
    const normalized = wallpaperId.trim().toLowerCase();
    if (WALLPAPER_ID_PATTERN.test(normalized)) {
      url.searchParams.set(WALLPAPER_PARAM, normalized);
    }
  }
  if (metrics.length === 4 && !isDefaultMetrics(metrics, defaultMetrics)) {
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
