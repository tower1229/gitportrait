import type { ProfileDataResponse } from "@/shared/types/profile";
import type { RawGraphQLPrimaryUser, RawGraphQLYearCollection } from "./graphql-queries";
import { analyzeCalendar, analyzeCareer } from "./contribution-analysis";
import { analyzeRepositories } from "./repository-analysis";
import { selectPrideMetrics } from "./pride-metrics";
import { calculateMultiDimensionScores } from "./score";

export type { RawGraphQLRepo, RawGraphQLPrimaryUser, RawGraphQLYearCollection } from "./graphql-queries";
export { formatCompactNumber } from "@/shared/utils/format-compact-number";
export { formatPrideMetrics } from "./pride-metrics";

export interface AnalyzeProfileOptions {
  includesPrivate: boolean;
  yearsPartial: boolean;
  cached?: boolean;
  nowMs?: number;
}

function buildStats(
  totals: ReturnType<typeof analyzeCareer>["totals"],
  followers: number,
  totalStars: number,
  totalForks: number,
): ProfileDataResponse["stats"] {
  const { careerPRs, careerReviews, careerTotal } = totals;
  const starPerFollower =
    followers > 0
      ? Math.round((totalStars / followers) * 10) / 10
      : totalStars;
  const forkToStarPct =
    totalStars > 0 ? Math.round((totalForks / totalStars) * 100) : 0;
  const reviewToPrPct =
    careerPRs > 0 ? Math.round((careerReviews / careerPRs) * 100) : 0;

  let influenceArchetypeZh = "独立潜行者";
  if (totalStars >= 100 && starPerFollower >= 5) {
    influenceArchetypeZh = "作品先于本人（高星粉比）";
  } else if (followers >= 200 && starPerFollower < 1.5) {
    influenceArchetypeZh = "社区引力型";
  } else if (forkToStarPct >= 22 && totalForks >= 20) {
    influenceArchetypeZh = "实用工具/基建作者";
  } else if (careerReviews >= 50 && reviewToPrPct >= 40) {
    influenceArchetypeZh = "代码守门人";
  } else if (careerTotal >= 1500) {
    influenceArchetypeZh = "高产实干派";
  }

  return {
    totalStars,
    totalForks,
    ...totals,
    starPerFollower,
    forkToStarPct,
    reviewToPrPct,
    influenceArchetypeZh,
  };
}

function displayScores(
  identity: ProfileDataResponse["identity"],
  stats: ProfileDataResponse["stats"],
  languageDiversity: number,
  createdAt: number,
  nowMs: number,
): ProfileDataResponse["scores"] {
  const scores = calculateMultiDimensionScores({
    commits: stats.careerCommits,
    contributedRepos: identity.contributedRepos,
    pullRequests: stats.careerPRs,
    reviews: stats.careerReviews,
    issues: stats.careerIssues,
    totalStars: stats.totalStars,
    totalForks: stats.totalForks,
    followers: identity.followers,
    languageDiversity,
    publicRepos: identity.publicOwnedRepos,
    following: identity.following,
    createdAt,
  }, nowMs);

  return {
    overallGrade: scores.overallGrade,
    totalScore: Math.round(scores.totalScore * 10) / 10,
    bestDimension: scores.bestDimension,
    commitScore: Math.round(scores.commitScore * 10) / 10,
    collaborationScore: Math.round(scores.collaborationScore * 10) / 10,
    influenceScore: Math.round(scores.influenceScore * 10) / 10,
    explorationScore: Math.round(scores.explorationScore * 10) / 10,
  };
}

export function analyzeGraphQLProfile(
  primaryUser: RawGraphQLPrimaryUser,
  yearlyMap: Record<string, RawGraphQLYearCollection | undefined> | null,
  yearsQueried: number[],
  options: AnalyzeProfileOptions
): ProfileDataResponse {
  const nowMs = options.nowMs ?? Date.now();
  const createdMs = new Date(primaryUser.createdAt).getTime();
  const accountYears = Math.max(
    0.1,
    Math.round(((nowMs - createdMs) / (365.25 * 24 * 3600 * 1000)) * 10) / 10
  );
  const { rhythm, calendarWeeks } = analyzeCalendar(primaryUser.contributionsCollection);
  const { yearlyTrend, peakYear, totals } = analyzeCareer(
    primaryUser.contributionsCollection, yearlyMap, yearsQueried, nowMs, rhythm.lastYearTotal,
  );
  const {
    totalStars, totalForks, publicOwnedRepos, languages,
    pinnedRepos, flagshipRepos, recentRepos, craftSignals,
  } = analyzeRepositories(primaryUser);

  const identity = {
    login: primaryUser.login,
    name: primaryUser.name || null,
    avatarUrl: primaryUser.avatarUrl,
    bio: primaryUser.bio || null,
    company: primaryUser.company || null,
    location: primaryUser.location || null,
    websiteUrl: primaryUser.websiteUrl || null,
    createdAt: primaryUser.createdAt,
    accountYears,
    followers: primaryUser.followers.totalCount || 0,
    following: primaryUser.following.totalCount || 0,
    publicOwnedRepos,
    contributedRepos: primaryUser.repositoriesContributedTo.totalCount || 0,
  };
  const stats = buildStats(totals, identity.followers, totalStars, totalForks);
  const meta = {
    fetchedAt: nowMs,
    cached: Boolean(options.cached),
    includesPrivate: options.includesPrivate,
    yearsPartial: options.yearsPartial,
    yearsCovered: yearlyTrend.length,
  };
  const { defaultPrideKeys, prideMetrics } = selectPrideMetrics({ identity, stats, rhythm, peakYear, meta });
  return {
    identity,
    stats,
    rhythm,
    scores: displayScores(identity, stats, languages.length, createdMs, nowMs),
    defaultPrideKeys,
    languages,
    yearlyTrend,
    peakYear,
    calendarWeeks,
    pinnedRepos,
    flagshipRepos,
    recentRepos,
    craftSignals,
    meta,
    prideMetrics,
  };
}
