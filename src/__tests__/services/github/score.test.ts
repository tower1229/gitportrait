/**
 * Score Calculation Tests
 *
 * Tests for the multi-dimension scoring algorithm (PRD core feature).
 */

import { describe, it, expect, vi } from "vitest";
import { DIMENSION_WEIGHTS } from "@/shared/constants/score";
import {
  calculateMultiDimensionScores,
  calculateDirectScore,
  getOptimizedContributionGrade,
  calculateCommitScore,
  calculateCollaborationScore,
  calculateInfluenceScore,
  calculateExplorationScore,
  getBestDimension,
} from "@/services/github/score";

describe("calculateMultiDimensionScores", () => {
  const baseData = {
    commits: 500,
    contributedRepos: 20,
    pullRequests: 50,
    reviews: 30,
    issues: 20,
    totalStars: 100,
    totalForks: 20,
    followers: 50,
    following: 100,
    languageDiversity: 5,
    publicRepos: 25,
    createdAt: Date.now() - 3 * 365 * 24 * 60 * 60 * 1000, // 3 years ago
  };

  it.each([
    ["CODE_ARCHITECT", "commitScore"],
    ["COMMUNITY_BUILDER", "collaborationScore"],
    ["OPEN_SOURCE_PIONEER", "influenceScore"],
    ["INNOVATION_EXPLORER", "explorationScore"],
  ] as const)("uses the configured %s weight for %s", (weight, dimension) => {
    const original = { ...DIMENSION_WEIGHTS };
    try {
      Object.assign(DIMENSION_WEIGHTS, {
        CODE_ARCHITECT: 0, COMMUNITY_BUILDER: 0, OPEN_SOURCE_PIONEER: 0, INNOVATION_EXPLORER: 0,
        [weight]: 1,
      });
      const result = calculateMultiDimensionScores(baseData);
      expect(result.totalScore).toBe(Math.floor(result[dimension] * 100) / 100);
    } finally {
      Object.assign(DIMENSION_WEIGHTS, original);
    }
  });

  it("preserves the original equal-weight scores with a single reference time", () => {
    const fixedTime = Date.UTC(2025, 11, 31);
    const spy = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2035, 0, 1));
    try {
      const result = calculateMultiDimensionScores({
        ...baseData, createdAt: Date.UTC(2023, 0, 1),
      }, fixedTime);
      expect(result).toEqual({
        commitScore: 71.91, collaborationScore: 67.9, influenceScore: 59.7, explorationScore: 92.5,
        overallGrade: "B", totalScore: 73, bestDimension: "创新探索者", bestDimensionScore: 92.5,
        dataVersion: "v4.2", calculatedAt: fixedTime,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("returns all required fields", () => {
    const result = calculateMultiDimensionScores(baseData);

    expect(result).toHaveProperty("commitScore");
    expect(result).toHaveProperty("collaborationScore");
    expect(result).toHaveProperty("influenceScore");
    expect(result).toHaveProperty("explorationScore");
    expect(result).toHaveProperty("overallGrade");
    expect(result).toHaveProperty("totalScore");
    expect(result).toHaveProperty("bestDimension");
    expect(result).toHaveProperty("bestDimensionScore");
    expect(result).toHaveProperty("dataVersion");
    expect(result).toHaveProperty("calculatedAt");
  });

  it("scores are within valid range (0-100)", () => {
    const result = calculateMultiDimensionScores(baseData);

    expect(result.commitScore).toBeGreaterThanOrEqual(0);
    expect(result.commitScore).toBeLessThanOrEqual(100);
    expect(result.collaborationScore).toBeGreaterThanOrEqual(0);
    expect(result.collaborationScore).toBeLessThanOrEqual(100);
    expect(result.influenceScore).toBeGreaterThanOrEqual(0);
    expect(result.influenceScore).toBeLessThanOrEqual(100);
    expect(result.explorationScore).toBeGreaterThanOrEqual(0);
    expect(result.explorationScore).toBeLessThanOrEqual(100);
  });

  it("returns valid grade (S, A, B, C, D)", () => {
    const result = calculateMultiDimensionScores(baseData);
    expect(["S", "A", "B", "C", "D"]).toContain(result.overallGrade);
  });

  it("handles zero/minimum values gracefully", () => {
    const minimalData = {
      commits: 0,
      contributedRepos: 0,
      pullRequests: 0,
      reviews: 0,
      issues: 0,
      totalStars: 0,
      totalForks: 0,
      followers: 0,
      following: 0,
      languageDiversity: 0,
      publicRepos: 0,
      createdAt: Date.now(), // Just created
    };

    const result = calculateMultiDimensionScores(minimalData);

    expect(result.commitScore).toBeGreaterThanOrEqual(0);
    expect(result.collaborationScore).toBeGreaterThanOrEqual(0);
    expect(result.influenceScore).toBeGreaterThanOrEqual(0);
    expect(result.explorationScore).toBeGreaterThanOrEqual(0);
    expect(result.overallGrade).toBe("D");
  });

  it("handles extremely high values", () => {
    const highData = {
      commits: 100000,
      contributedRepos: 1000,
      pullRequests: 5000,
      reviews: 3000,
      issues: 2000,
      totalStars: 100000,
      totalForks: 50000,
      followers: 100000,
      following: 1000,
      languageDiversity: 50,
      publicRepos: 500,
      createdAt: Date.now() - 10 * 365 * 24 * 60 * 60 * 1000, // 10 years ago
    };

    const result = calculateMultiDimensionScores(highData);

    // All scores should be capped at 100
    expect(result.commitScore).toBeLessThanOrEqual(100);
    expect(result.collaborationScore).toBeLessThanOrEqual(100);
    expect(result.influenceScore).toBeLessThanOrEqual(100);
    expect(result.explorationScore).toBeLessThanOrEqual(100);

    // Should achieve S grade
    expect(result.overallGrade).toBe("S");
  });

  it("returns consistent results for same input", () => {
    const result1 = calculateMultiDimensionScores(baseData);
    const result2 = calculateMultiDimensionScores(baseData);

    expect(result1.commitScore).toBe(result2.commitScore);
    expect(result1.collaborationScore).toBe(result2.collaborationScore);
    expect(result1.influenceScore).toBe(result2.influenceScore);
    expect(result1.explorationScore).toBe(result2.explorationScore);
    expect(result1.overallGrade).toBe(result2.overallGrade);
    expect(result1.totalScore).toBe(result2.totalScore);
  });
});

describe("getOptimizedContributionGrade", () => {
  it("returns S for 3+ excellent domains (score >= 80)", () => {
    const scores = {
      commitScore: 85,
      collaborationScore: 85,
      influenceScore: 85,
      explorationScore: 70,
    };
    expect(getOptimizedContributionGrade(scores)).toBe("S");
  });

  it("returns A for 2 excellent domains", () => {
    const scores = {
      commitScore: 85,
      collaborationScore: 85,
      influenceScore: 70,
      explorationScore: 70,
    };
    expect(getOptimizedContributionGrade(scores)).toBe("A");
  });

  it("returns B for 1 excellent domain", () => {
    const scores = {
      commitScore: 85,
      collaborationScore: 70,
      influenceScore: 70,
      explorationScore: 70,
    };
    expect(getOptimizedContributionGrade(scores)).toBe("B");
  });

  it("returns C when max score < 80", () => {
    const scores = {
      commitScore: 70,
      collaborationScore: 65,
      influenceScore: 75,
      explorationScore: 60,
    };
    expect(getOptimizedContributionGrade(scores)).toBe("C");
  });

  it("returns D when max score < 60", () => {
    const scores = {
      commitScore: 50,
      collaborationScore: 40,
      influenceScore: 55,
      explorationScore: 30,
    };
    expect(getOptimizedContributionGrade(scores)).toBe("D");
  });
});

describe("calculateDirectScore", () => {
  it("returns 0 for zero or negative values", () => {
    expect(calculateDirectScore(0, 100)).toBe(0);
    expect(calculateDirectScore(-10, 100)).toBe(0);
  });

  it("returns score within range for positive values", () => {
    const score = calculateDirectScore(50, 100);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("approaches but never exceeds maxScore", () => {
    const score = calculateDirectScore(10000, 100);
    expect(score).toBeLessThanOrEqual(100);
  });
});

describe("getBestDimension", () => {
  it("returns the dimension with highest score", () => {
    const scores = {
      commitScore: 70,
      collaborationScore: 85,
      influenceScore: 60,
      explorationScore: 75,
    };
    const result = getBestDimension(scores);
    expect(result.score).toBe(85);
  });

  it("returns correct label for best dimension", () => {
    const scores = {
      commitScore: 100,
      collaborationScore: 50,
      influenceScore: 60,
      explorationScore: 75,
    };
    const result = getBestDimension(scores);
    expect(result.score).toBe(100);
    expect(result.dimension).toBe("commitScore");
  });
});

describe("Individual dimension scores", () => {
  it("calculateCommitScore handles valid input", () => {
    const score = calculateCommitScore(
      500,
      20,
      Date.now() - 2 * 365 * 24 * 60 * 60 * 1000
    );
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("calculateCollaborationScore handles valid input", () => {
    const score = calculateCollaborationScore(50, 30, 20, 100, 50);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("calculateInfluenceScore handles valid input", () => {
    const score = calculateInfluenceScore(
      100,
      20,
      50,
      100,
      Date.now() - 2 * 365 * 24 * 60 * 60 * 1000
    );
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("calculateExplorationScore handles valid input", () => {
    const score = calculateExplorationScore(
      5,
      25,
      100,
      Date.now() - 2 * 365 * 24 * 60 * 60 * 1000
    );
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });
});

