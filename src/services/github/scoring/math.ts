import { MAX_SCORE, MIN_SCORE, SCORE_PRECISION } from "@/shared/constants/score";

export function roundDimensionScore(value: number): number {
  const bounded = Math.min(MAX_SCORE, Math.max(MIN_SCORE, value));
  return Math.round(bounded * SCORE_PRECISION) / SCORE_PRECISION;
}

// Score thresholds use 365-day years. Profile display uses 365.25-day years.
export function scoringAgeYears(createdAt: number, nowMs: number): number {
  return (nowMs - createdAt) / (365 * 24 * 60 * 60 * 1000);
}
