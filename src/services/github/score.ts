import { getAllDimensionConfigs } from "@/shared/constants/dimensions";
import {
  MAX_SCORE,
  MIN_SCORE,
  LOG_GROWTH_MAX_MULTIPLIER,
  SCORE_PRECISION,
  EXCELLENT_THRESHOLD,
  GOOD_THRESHOLD,
  DIMENSION_WEIGHTS,
  DATA_VERSION,
} from "@/shared/constants/score";
import { calculateCommitScore } from "./scoring/commit";
import { calculateCollaborationScore } from "./scoring/collaboration";
import { calculateInfluenceScore } from "./scoring/influence";
import { calculateExplorationScore } from "./scoring/exploration";

// Keep the existing entry point for consumers of individual score components.
export * from "./scoring/commit";
export * from "./scoring/collaboration";
export * from "./scoring/influence";
export * from "./scoring/exploration";

export interface DimensionScores {
  commitScore: number;
  collaborationScore: number;
  influenceScore: number;
  explorationScore: number;
}

export interface MultiDimensionScore extends DimensionScores {
  overallGrade: string;
  totalScore: number;
  bestDimension: string;
  bestDimensionScore: number;
  dataVersion: string;
  calculatedAt: number;
}

export function calculateDirectScore(
  value: number,
  baseValue: number,
  maxScore: number = MAX_SCORE
): number {
  if (value <= 0) return MIN_SCORE;

  const score =
    (maxScore * Math.log(1 + value / baseValue)) /
    Math.log(1 + LOG_GROWTH_MAX_MULTIPLIER);

  return Math.min(maxScore, Math.max(MIN_SCORE, score));
}

export function getOptimizedContributionGrade(scores: DimensionScores): string {
  const { count, maxScore } = getExcellentDomains(scores);
  if (maxScore < GOOD_THRESHOLD) return "D";
  if (maxScore < EXCELLENT_THRESHOLD) return "C";
  if (count >= 3) return "S";
  return count === 2 ? "A" : "B";
}

export function getExcellentDomains(scores: DimensionScores): {
  count: number;
  domains: Array<{
    name: string;
    score: number;
    label: string;
  }>;
  maxScore: number;
} {
  const dimensions = getAllDimensionConfigs().map((config) => ({
    name: config.scoreKey,
    score: scores[config.scoreKey],
    label: config.label,
  }));

  const excellentDomains = dimensions.filter(
    (d) => d.score >= EXCELLENT_THRESHOLD
  );
  const maxScore = Math.max(...dimensions.map((d) => d.score));

  return {
    count: excellentDomains.length,
    domains: excellentDomains,
    maxScore,
  };
}

export function calculateMultiDimensionScores(data: {
  commits: number;
  contributedRepos: number;
  pullRequests: number;
  reviews: number;
  issues: number;
  totalStars: number;
  totalForks: number;
  followers: number;
  languageDiversity: number;
  publicRepos: number;
  following: number;
  createdAt: number;
}, nowMs = Date.now()): MultiDimensionScore {
  const commitScore = calculateCommitScore(
    data.commits,
    data.contributedRepos,
    data.createdAt,
    nowMs,
  );

  const collaborationScore = calculateCollaborationScore(
    data.pullRequests,
    data.reviews,
    data.issues,
    data.following,
    data.followers
  );

  const influenceScore = calculateInfluenceScore(
    data.totalStars,
    data.totalForks,
    data.followers,
    data.following,
    data.createdAt,
    nowMs,
  );

  const explorationScore = calculateExplorationScore(
    data.languageDiversity,
    data.publicRepos,
    data.following,
    data.createdAt,
    nowMs,
  );

  const dimensionScores: DimensionScores = {
    commitScore,
    collaborationScore,
    influenceScore,
    explorationScore,
  };

  const overallGrade = getOptimizedContributionGrade(dimensionScores);
  const bestDimension = getBestDimension(dimensionScores);

  const weighted =
    commitScore * DIMENSION_WEIGHTS.CODE_ARCHITECT +
    collaborationScore * DIMENSION_WEIGHTS.COMMUNITY_BUILDER +
    influenceScore * DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER +
    explorationScore * DIMENSION_WEIGHTS.INNOVATION_EXPLORER;
  const totalScore = Math.floor(weighted * SCORE_PRECISION) / SCORE_PRECISION;

  return {
    ...dimensionScores,
    overallGrade,
    totalScore,
    bestDimension: bestDimension.label,
    bestDimensionScore: bestDimension.score,
    dataVersion: DATA_VERSION,
    calculatedAt: nowMs,
  };
}

export function getBestDimension(scores: DimensionScores): {
  dimension: string;
  score: number;
  label: string;
} {
  const dimensions = getAllDimensionConfigs().map((config) => ({
    key: config.scoreKey,
    score: scores[config.scoreKey],
    label: config.label,
  }));

  const best = dimensions.reduce((prev, current) =>
    current.score > prev.score ? current : prev
  );

  return {
    dimension: best.key,
    score: best.score,
    label: best.label,
  };
}
