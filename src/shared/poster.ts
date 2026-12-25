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
export const PORTRAIT_ID_PATTERN = /^[a-z0-9_-]{1,64}$/i;

export type PosterBackgroundMode = "wallpaper" | "portrait";
export type PosterAvatarMode = "github" | "portrait";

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

export function cleanRoleText(value?: string | null): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text && text !== "—" ? text : "";
}

export function hasRoleText(value?: string | null): boolean {
  return cleanRoleText(value).length > 0;
}

export function formatFrameNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

export function isHistoricalPortrait(
  portrait: { movieWork?: string | null; movieRole?: string | null },
  soul?: { movieWork?: string | null; movieRole?: string | null } | null,
): boolean {
  if (!soul) return false;
  const pRole = cleanRoleText(portrait.movieRole).toLowerCase();
  const sRole = cleanRoleText(soul.movieRole).toLowerCase();
  if (pRole && sRole) return pRole !== sRole;
  const pWork = cleanRoleText(portrait.movieWork).toLowerCase();
  const sWork = cleanRoleText(soul.movieWork).toLowerCase();
  if (pWork && sWork) return pWork !== sWork;
  return false;
}
