import type { PrideMetricKey } from "./types/profile";

export const COMPOSITION_METHODS = [
  "original",
  "split",
  "shift-0.025",
  "shift-0.045",
] as const;

export type CompositionMethod = (typeof COMPOSITION_METHODS)[number];

export interface WallpaperManifestItem {
  path: string;
  move: boolean;
  method?: CompositionMethod;
}

export interface WallpaperManifestPayload {
  version: 1;
  items: WallpaperManifestItem[];
}

export const WALLPAPER_ID_PATTERN = /^[a-z0-9]{3,64}$/;
export const WALLPAPER_HEX_ID_PATTERN = /^[a-f0-9]{8,64}$/;

export const PRIDE_METRIC_KEYS: readonly PrideMetricKey[] = [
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
];

export const ALLOWED_PRIDE_METRIC_KEYS = new Set<string>(PRIDE_METRIC_KEYS);
