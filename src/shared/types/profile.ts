import type { PosterAvatarMode, PosterBackgroundMode } from "../poster";
import type { FaceRegion } from "../portrait-faces";

/**
 * Shared types for Lean GitPortrait v4
 * - L1: 2-Request GraphQL profile & Layer 2 deterministic analysis
 * - L2: Single-step DeepSeek-Flash (thinking: disabled) soul card
 * - L3: Free authenticated AI movie portrait image
 */

export type SoulLocale = "zh";

export type SoulPalette = "noir" | "amber" | "cobalt" | "emerald" | "crimson";

export type PrideMetricKey =
  | "totalStars"
  | "careerTotal"
  | "careerCommits"
  | "longestStreak"
  | "accountYears"
  | "totalForks"
  | "peakDay"
  | "careerPRs"
  | "publicRepos"
  | "followers";

export interface PrideMetricItem {
  key: PrideMetricKey;
  labelZh: string;
  value: number;
  displayValue: string;
  sublabelZh?: string;
  prideScore: number;
}

export interface ProfileLanguageItem {
  name: string;
  color: string;
  bytes: number;
  percentage: number;
}

export interface ProfileRepoItem {
  name: string;
  description: string | null;
  url: string;
  stars: number;
  forks: number;
  language: string | null;
  languageColor: string | null;
  topics: string[];
  createdAt: string;
  pushedAt: string;
  spanYears: number;
  isPinned: boolean;
}

export interface ProfileYearlyPoint {
  year: number;
  total: number;
  commits: number;
  prs: number;
  issues: number;
  reviews: number;
}

export interface ProfileCalendarDay {
  date: string;
  weekday: number;
  count: number;
}

export interface ProfileCalendarWeek {
  days: ProfileCalendarDay[];
  total: number;
}

export interface PortraitRecord {
  id: string;
  imageUrl: string;
  faceRegions?: FaceRegion[];
  /** Only returned to the owner on profile load, never an authorization grant. */
  faceRetryPending?: true;
  tagline?: string | null;
  movieWork: string | null;
  movieRole: string | null;
  createdAt: number;
}

export interface PortraitGenerationResult extends PortraitRecord {
  tagline: string;
  movieWork: string;
  movieRole: string;
  quota: FreePortraitQuotaStatus;
}

export interface PosterPreference {
  wallpaperId: string | null;
  metrics: PrideMetricKey[] | null;
  backgroundMode?: PosterBackgroundMode | null;
  portraitId?: string | null;
  avatarMode?: PosterAvatarMode | null;
  updatedAt: number;
}

export interface ProfileDataResponse {
  identity: {
    login: string;
    name: string | null;
    avatarUrl: string;
    bio: string | null;
    company: string | null;
    location: string | null;
    websiteUrl: string | null;
    createdAt: string;
    accountYears: number;
    followers: number;
    following: number;
    publicOwnedRepos: number;
    contributedRepos: number;
  };
  stats: {
    totalStars: number;
    totalForks: number;
    careerTotal: number;
    careerCommits: number;
    careerPRs: number;
    careerIssues: number;
    careerReviews: number;
    starPerFollower: number;
    forkToStarPct: number;
    reviewToPrPct: number;
    influenceArchetypeZh: string;
  };
  rhythm: {
    lastYearTotal: number;
    activeDays: number;
    activeWeeks: number;
    longestStreak: number;
    currentStreak: number;
    longestBreak: number;
    peakDay: {
      date: string;
      count: number;
    };
    weekendRatioPct: number;
    rhythmTypeZh: string;
  };
  scores: {
    overallGrade: string;
    totalScore: number;
    bestDimension: string;
    commitScore: number;
    collaborationScore: number;
    influenceScore: number;
    explorationScore: number;
  };
  prideMetrics: PrideMetricItem[];
  defaultPrideKeys: PrideMetricKey[];
  languages: ProfileLanguageItem[];
  yearlyTrend: ProfileYearlyPoint[];
  peakYear: ProfileYearlyPoint | null;
  calendarWeeks: ProfileCalendarWeek[];
  pinnedRepos: ProfileRepoItem[];
  flagshipRepos: ProfileRepoItem[];
  recentRepos: ProfileRepoItem[];
  craftSignals: {
    experimentalRatioPct: number;
    longestLivedRepo: { name: string; years: number } | null;
  };
  meta: {
    fetchedAt: number;
    cached: boolean;
    includesPrivate: boolean;
    publicCalendar?: false;
    yearsPartial: boolean;
    yearsCovered: number;
  };
  /** Optional public portrait image if the owner has already generated one */
  portraitImage?: PortraitRecord | null;
  /** All completed public portrait images (newest first) */
  portraits?: PortraitRecord[];
  /** Cached Chinese soul card, if already generated */
  cachedSoul?: SoulPortraitResult | null;
  /** Whether the current authenticated viewer owns this profile */
  isOwner?: boolean;
  /** Owner's saved default poster background and metrics (from KV) */
  posterPreference?: PosterPreference | null;
  /** Anti-abuse / feature availability hints for the client */
  runtimeConfig?: {
    turnstileSiteKey: string | null;
    soulDailyExhausted: boolean;
    portraitDailyExhausted: boolean;
  };
}

// Public contribution calendars provide totals but no per-action counts.
type CalendarYear = Pick<ProfileYearlyPoint, "year" | "total"> &
  Record<"commits" | "prs" | "issues" | "reviews", null>;
type Breakdown = "careerCommits" | "careerPRs" | "careerIssues" | "careerReviews" | "reviewToPrPct";

export type ProfileView = ProfileDataResponse | (
  Omit<ProfileDataResponse, "stats" | "scores" | "yearlyTrend" | "peakYear" | "meta"> & {
    stats: Omit<ProfileDataResponse["stats"], Breakdown> & Record<Breakdown, null>;
    scores: null;
    yearlyTrend: CalendarYear[];
    peakYear: CalendarYear | null;
    meta: Omit<ProfileDataResponse["meta"], "publicCalendar"> & {
      publicCalendar: true;
      includesPrivate: false;
    };
  }
);

export interface SoulTraitItem {
  label: string;
  evidence: string;
}

export interface SoulPortraitResult {
  username: string;
  locale: SoulLocale;
  movieWork: string;
  movieRole: string;
  roleReason: string;
  archetypeTitle: string;
  tagline: string;
  traits: SoulTraitItem[];
  gazeParagraph: string;
  palette: SoulPalette;
  generatedAt: number;
  model: string;
  cached?: boolean;
}

export interface FreePortraitQuotaStatus {
  authenticated: boolean;
  isOwner: boolean;
  eligible: boolean;
  ineligibleReason?: string;
  userUsed: number;
  userLimit: number;
  userRemaining: number;
  dailyGlobalUsed: number;
  dailyGlobalLimit: number;
  dailyGlobalRemaining: number;
  latestPortrait: PortraitRecord | null;
  portraits: PortraitRecord[];
}

export const FEATURED_DEVELOPERS = [
  {
    login: "torvalds",
    label: "Linus Torvalds",
    hintZh: "Linux & Git 之父",
  },
  {
    login: "antfu",
    label: "Anthony Fu",
    hintZh: "Vite / Vue 核心维护者",
  },
  {
    login: "yyx990803",
    label: "Evan You",
    hintZh: "Vue & Vite 创始人",
  },
  {
    login: "sindresorhus",
    label: "Sindre Sorhus",
    hintZh: "千个开源包作者",
  },
] as const;
